/**
 * Exercises complete normalized permission-source projections against real roots, inline policy frames and Group memberships.
 * Canonical editor/current readers retain empty policy lifetimes and full explicit rosters; recipient-selected compiled readers
 * retain every selected word without disclosing unrelated memberships. Cases cover bounded transfer and cached byte extents,
 * malformed unrequested evidence, historical UUID conversion/refusal and shared immutable upstream Event facts.
 * Historical physical fixtures invoke the real migration before canonical point/batch/relational and full-roster inspection.
 * Tracked setup/cases drain before datasource closure, and encoding fixtures restore their captured columns and rows.
 * These direct prepared entry points do not authenticate HTTP sessions, activate normalized routes or convert legacy grants.
 */

import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import type {QueryRunner} from 'typeorm';
import {QueryFailedError} from 'typeorm';
import type {TestValueCallback, TestValueFactory} from '../../src/types/tests/TestTypes';
import type {PermissionPair, PermissionResourceReference, PermissionQueryScope} from '../../src/types/server/PermissionTypes';

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {
    readCurrentPermissionAccess, readPermissionAccess, withLockedPermissionWrite,
} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {readCompiledPermissionSources} from '../../src/backend/modules/database/services/permissions/PermissionSourceService';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/permissions/reads/reading';
import {
    evaluatePermissionBatch, evaluatePermissions, withPermissionQuery,
} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {evaluatePermissionFacts} from '../../src/backend/modules/permissions/evaluation/evaluation';
import {loadFullPermissionSourcesForTest} from '../keywords/permissionSourceKeywords';
import {writePermissionGroupDecisions} from '../../src/backend/modules/permissions/management/policies';
import {permissionPairIndex, PERMISSION_WORD_COUNT} from '../../src/backend/modules/permissions/evaluation/compilation';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {
    readPermissionIdentityColumnStorage, preparePermissionIdentityTextStorage, migratePermissionIdentityFixture, expectPermissionIdentityMigrationRefusal,
} from '../support/permissionIdentityStorage';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';

const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};
const resourceIdentityStorage = [
    {charset: 'utf8mb4', collation: 'utf8mb4_unicode_ci'},
    {charset: 'utf8mb4', collation: 'utf8mb4_bin'},
    {charset: 'latin1', collation: 'latin1_swedish_ci'},
    {charset: 'ucs2', collation: 'ucs2_general_ci'},
    {charset: 'ucs2', collation: 'ucs2_bin'},
] as const;

/**
 * Run the supplied assertion action while the actual audience-policy resource_id column uses one selected encoding.
 * Capture its SHOW CREATE definition, physical information_schema attributes and driver-returned rows on an owned QueryRunner.
 * Restore that exact definition and compare retained rows/attributes after the action, then attempt runner release even if restoration fails.
 * The caller supplies a listed charset/collation and owns removal of its inserted headers before restoration;
 * this helper prepares only the disposable polymorphic text reference; its action explicitly owns any real fixture migration.
 */
async function withAudienceResourceStorage(encoding: (typeof resourceIdentityStorage)[number],
    action: TestValueCallback<QueryRunner, Promise<void>>): Promise<void> {
    const runner = AppDataSource.createQueryRunner();
    try {

        // Hold a real runner while capturing the polymorphic audience reference definition, physical attributes and retained rows.
        await runner.connect();
        const table = runner.dataSource.driver.escape(AppDataSource.getMetadata(PermissionAudiencePolicy).tableName);
        const column = runner.dataSource.driver.escape('resource_id');
        const [before] = await runner.query(`SHOW CREATE TABLE ${table}`) as Array<Record<string, string>>;
        const definition = before!['Create Table']!.split('\n').map(line => line.trim())
            .find(line => line.startsWith(`${column} `))!.replace(/,$/, '');
        const originalStorage = await readPermissionIdentityColumnStorage(runner, AppDataSource.getMetadata(PermissionAudiencePolicy).tableName, 'resource_id');
        const retained = await runner.query(`SELECT * FROM ${table}`) as Array<Record<string, unknown>>;
        try {

            // MODIFY preserves preexisting policy identities and inline data. The
            // tested column is a polymorphic resource key, never a physical FK.
            await runner.query(`ALTER TABLE ${table} MODIFY ${column} char(36) CHARACTER SET ${encoding.charset} COLLATE ${encoding.collation} NOT NULL`);

            // Run the supplied assertions only after the actual column encoding changed; its inner cleanup must remove case-created rows before restoration.
            await action(runner);
        } finally {

            // Restore the exact captured column syntax before comparing every retained row and physical information_schema attribute.
            await runner.query(`ALTER TABLE ${table} MODIFY ${definition}`);
            const after = await runner.query(`SELECT * FROM ${table}`) as Array<Record<string, unknown>>;
            expect(after.map(row => JSON.stringify(row)).sort()).toEqual(retained.map(row => JSON.stringify(row)).sort());
            const restoredStorage = await readPermissionIdentityColumnStorage(runner, AppDataSource.getMetadata(PermissionAudiencePolicy).tableName, 'resource_id');
            expect(restoredStorage).toEqual(originalStorage);
        }
    } finally {

        // Attempt release even when encoding setup, assertions or restoration rejects; the outer finally owns that release attempt.
        await runner.release();
    }
}

describe('complete inline permission-source projections',

    /**
     * Register complete inline-source projection and physical-identity scenarios over the actual normalized persistence owners.
     * The outer setup initializes guarded storage, ordinary cases inspect actual canonical/compiled evidence and two nested suites
     * temporarily change Group text encoding for raw FK witnesses. Case assertions distinguish source completeness from effective values;
     * the suite definition supplies no alternate evaluator, route activation or SQL result.
     */
    () => {
        beforeAll(

            /**
             * Initialize the guarded disposable integration database through the registered fixture wrapper.
             * Await its actual completion under the existing 300 second budget before any policy/root or physical-column fixture starts.
             * No expected source frame, Group membership or effective permission is supplied by this setup callback.
             */
            async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
        beforeEach(drainIntegrationDatabaseFixtures);
        afterEach(drainIntegrationDatabaseFixtures);
        afterAll(

            /**
             * Drain registered source/encoding work before closing this file's actual integration datasource.
             * Nested suite hooks own their physical restoration and individual cases own their inserted corrupt rows.
             * This final hook closes the pool after registered work settles; it does not cancel running SQL or manufacture successful restoration.
             */
            async () => {

                // Settle tracked source/encoding lifetimes before releasing the actual datasource pool.
                await drainIntegrationDatabaseFixtures();
                await closeIntegrationDatabase();
            });

        /**
         * Persist one Survey with populated/empty personal, audience and Group policies plus another recipient's memberships.
         * Compare actual canonical numeric header identities with complete recipient-selected compiled facts, including inactive audience evidence and empty lifetimes.
         * Require the explicit Deny/Allow evaluation results and no outsider/group leakage, then empty the selected personal policy without deleting its header.
         * The second actual snapshot must still expose that empty personal lifetime rather than treating it as absent.
         */
        it('retains empty sources, separate numeric namespaces and every selected group cell without joining a roster', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const outsider = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Complete source projection', owner: {id: owner.id}});

            // Persist independent populated/empty header families and real recipient memberships so source completeness cannot be faked by an empty fixture.
            const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: actor.id},
                policyData: inlinePolicyData('survey', [{...description, value: 'allow'}, {...read, responsibility: 'share', value: 'deny'}])});
            await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'everyone',
                policyData: inlinePolicyData('survey', [{...read, value: 'allow'}, {...description, value: 'deny'}])});
            const emptyAudience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'participant',
                policyData: inlinePolicyData('survey')});
            await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'guest',
                policyData: inlinePolicyData('survey', [{...read, value: 'deny'}])});
            await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: outsider.id}, policyData: inlinePolicyData('survey')});
            const activeGroup = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...resource, name: 'Selected decisions',
                policyData: inlinePolicyData('survey', [{...read, value: 'deny'}, {...description, value: 'allow'}])});
            const emptyGroup = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...resource, name: 'Selected empty source', policyData: inlinePolicyData('survey')});
            const otherGroup = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...resource, name: 'Other recipient', policyData: inlinePolicyData('survey')});
            await AppDataSource.getRepository(PermissionGroupMember).insert([
                {groupId: activeGroup.id, profileId: actor.id}, {groupId: emptyGroup.id, profileId: actor.id},
                {groupId: activeGroup.id, profileId: outsider.id}, {groupId: otherGroup.id, profileId: outsider.id},
            ]);

            // Read actual canonical editor values first, retaining numeric identity and empty headers independently of compiled recipient facts.
            const [editor] = await readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
            const ownPolicy = editor!.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === actor.id)!;

            // Canonical editor rows retain actual numeric identities and empty lifetimes.
            expect(ownPolicy).toMatchObject({id: personal.id, decisions: expect.arrayContaining([
                    {...description, value: 'allow'}, {...read, responsibility: 'share', value: 'deny'},
                ])});
            expect(ownPolicy.decisions).toHaveLength(2);
            expect(editor!.audiences).toHaveLength(3);
            expect(editor!.audiences).toContainEqual({kind: 'audience', id: emptyAudience.id,
                target: {kind: 'audience', audience: 'participant'}, decisions: []});
            const [loaded] = await withPermissionReadSnapshot(

                /**
                 * Load every declared pair for the selected actor and Survey on the snapshot owner's supplied manager.
                 * Return the production complete-source result unchanged so the case can inspect numeric-free provenance and empty Group lifetimes.
                 * The callback opens no second connection and requests no unrelated recipient roster.
                 */
                manager => loadFullPermissionSourcesForTest([resource],
                    {accountKind: 'fullAccount', profileId: actor.id}, manager));
            expect(loaded!.status).toBe('complete');
            if (loaded!.status !== 'complete') throw new Error('Expected complete compiled source');

            // The actual compiled reader selects only this recipient and never a roster.
            expect(loaded!.facts.personalHeaderExists).toBe(true);
            expect(loaded!.facts).toMatchObject({ownerProfileId: owner.id, participant: false, eventSource: null});
            expect(loaded!.facts.decisions).toContainEqual(expect.objectContaining({value: 'deny',
                source: expect.objectContaining({policy: {kind: 'audience', audience: 'guest'}})}));
            expect(loaded!.facts.directGroupIds).toHaveLength(2);
            expect(loaded!.facts.directGroupIds).toEqual(expect.arrayContaining([activeGroup.id, emptyGroup.id]));
            expect(loaded!.facts.localPolicies).toContainEqual({policy: {kind: 'group', groupId: emptyGroup.id}, decisions: []});
            expect(loaded!.facts.decisions.filter(cell => cell.source.policy.kind === 'group' && cell.source.policy.groupId === activeGroup.id)).toHaveLength(2);
            expect(loaded!.facts.decisions.filter(cell => cell.source.policy.kind === 'personal')).toHaveLength(2);
            expect(JSON.stringify(loaded!.facts)).not.toContain(outsider.id);
            expect(JSON.stringify(loaded!.facts)).not.toContain(otherGroup.id);

            // Evaluate the real selected source graph after inspecting provenance; explicit result literals remain independent of production resolution.
            const result = await evaluatePermissions({resource, recipient: {accountKind: 'fullAccount', profileId: actor.id},
                context: 'ordinary', pairs: [read, description]});
            expect(result).toMatchObject({status: 'complete', results: [
                    {effectiveValue: 'unavailable', winningValue: 'deny'}, {effectiveValue: 'allow', winningValue: 'allow'},
                ]});

            // Empty personal lifetime is distinct from deleting its header. Reuse
            // this exact recipient/Group graph for the former basic-loading witness.
            await AppDataSource.getRepository(PermissionPersonalPolicy).update(personal.id, {policyData: inlinePolicyData('survey')});
            const [empty] = await withPermissionReadSnapshot(

                /**
                 * Reload the same recipient-selected source graph after the real personal policy was emptied in place.
                 * Use this newly admitted snapshot's supplied manager and preserve the production source result unchanged.
                 * The case separately checks that the actual header lifetime survives with zero explicit cells.
                 */
                manager => loadFullPermissionSourcesForTest([resource],
                    {accountKind: 'fullAccount', profileId: actor.id}, manager));
            expect(empty!.status).toBe('complete');
            if (empty!.status !== 'complete') throw new Error('Expected empty personal source lifetime');
            expect(empty!.facts.personalHeaderExists).toBe(true);
            expect(empty!.facts.localPolicies).toContainEqual({policy: {kind: 'personal', profileId: actor.id}, decisions: []});
            expect(JSON.stringify(empty!.facts)).not.toContain(outsider.id);
            expect(JSON.stringify(empty!.facts)).not.toContain(otherGroup.id);
        }));

        /**
         * Persist 102 directly joined Groups: 100 Allow sources, one Deny and one empty lifetime.
         * Require all selected Group IDs, exactly 101 explicit decisions and the empty Group's inspection entry through the actual bounded source loader.
         * Detailed evaluation must retain the unique Deny winner rather than truncate later transfers; finally delete the exact inserted Groups and root.
         */
        it('retains empty groups and the unique winning Deny across bounded policy transfers', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};

            // Create a selected Group set spanning bounded transfers, with the sole Deny and final empty lifetime at explicit later positions.
            const ids = Array.from({length: 102}, () => randomUUID());
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Bounded complete group cells', owner: {id: owner.id}});
            try {
                await AppDataSource.getRepository(PermissionGroup).insert(ids.map((id, index) => ({...resource, id, name: 'Selected source',
                    policyData: inlinePolicyData('survey', index === 101 ? [] : [{...read, value: index === 100 ? 'deny' : 'allow'}])})));
                await AppDataSource.getRepository(PermissionGroupMember).insert(ids.map(groupId => ({groupId, profileId: actor.id})));
                const [loaded] = await withPermissionReadSnapshot(

                    /**
                     * Read the complete 102-Group evidence graph for this actor on the supplied snapshot manager.
                     * Return the actual production loader promise so bounded policy transport and the final empty Group remain observable.
                     * This callback supplies no expected winner and never assembles its own permission facts.
                     */
                    manager => loadFullPermissionSourcesForTest([resource],
                        {accountKind: 'fullAccount', profileId: actor.id}, manager));
                expect(loaded!.status).toBe('complete');
                if (loaded!.status !== 'complete') throw new Error('Expected complete compiled groups');
                expect(loaded!.facts.directGroupIds).toHaveLength(102);
                expect(loaded!.facts.decisions).toHaveLength(101);
                expect(loaded!.facts.localPolicies).toContainEqual({policy: {kind: 'group', groupId: ids[101]}, decisions: []});
                expect(await evaluatePermissions({resource, recipient: {accountKind: 'fullAccount', profileId: actor.id},
                    context: 'ordinary', pairs: [read]})).toMatchObject({status: 'complete', results: [{winningValue: 'deny',
                        effectiveValue: 'unavailable', winners: [{policy: {kind: 'group', groupId: ids[100]}}]}]});
            } finally {

                // Remove this case's exact 102 Group owners and root in finally without touching another source selection.
                await AppDataSource.getRepository(PermissionGroup).delete(ids);
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        }));

        /**
         * Create one genuine Allow policy and read it through three fresh admitted snapshots with byte extents zero, current finite extent and zero again.
         * Require both zero-bound calls to reject with the storage-frame error and the middle call to expose the actual compiled Allow word.
         * The same finite SQL template shape may be reused, but each invocation must bind its own extent rather than retain the earlier request's value.
         */
        it('rebinds the current byte extent when reusing a cached compiled-source statement', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Per-catalogue physical extent', owner: {id: owner.id}});
            await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'everyone',
                policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])});

            // The SQL template shape is reused. Only this caller's finite byte bound
            // changes; it must never become an old constant retained in cached SQL.
            await expect(withPermissionReadSnapshot(

                /**
                 * Read the actual compiled source with a zero byte extent on this fresh supplied snapshot manager.
                 * Forward that exact bound to the real reader so the outer assertion can observe its frame-storage rejection.
                 * No caught error, fabricated empty frame or alternative SQL template is introduced here.
                 */
                manager => readCompiledPermissionSources(manager, [resource], actor.id, 0)))
                .rejects.toMatchObject({name: 'PermissionCompiledStorageError'});
            const [current] = await withPermissionReadSnapshot(

                /**
                 * Read the same actual source shape with the current finite compiled byte extent on the supplied manager.
                 * Return the real compiled storage projection rather than evaluating or recompiling it in the test.
                 * This middle request witnesses successful fresh parameter binding between the two zero-bound failures.
                 */
                manager => readCompiledPermissionSources(manager,
                    [resource], actor.id, PERMISSION_WORD_COUNT * 4));
            expect(current!.input.policies).toContainEqual(expect.objectContaining({
                target: {kind: 'audience', audience: 'everyone'}, compiled: expect.objectContaining({allow: [1]}),
            }));
            await expect(withPermissionReadSnapshot(

                /**
                 * Repeat the actual zero-extent read after the successful finite-bound request on another admitted snapshot.
                 * Forward the current bound unchanged so a cached statement cannot retain the preceding larger value.
                 * The outer rejection assertion owns the expected error identity.
                 */
                manager => readCompiledPermissionSources(manager, [resource], actor.id, 0)))
                .rejects.toMatchObject({name: 'PermissionCompiledStorageError'});
        }));

        /**
         * Store overlapping Allow/Deny bits for resource.read/pass in an actual selected Group joined to the root owner.
         * Request only resource.read/use so the corrupt pair is outside the consumer's requested subset.
         * Require unavailable failure before protected ownership grants authority, demonstrating full-frame validation rather than requested-bit-only inspection.
         */
        it('rejects an unrequested malformed compiled word before granting protected ownership', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Malformed selected source', owner: {id: owner.id}});

            // Construct conflicting bits in an unrequested stored pair, retaining a genuine selected owner Group rather than mocking validation.
            const data = inlinePolicyData('survey');
            const index = permissionPairIndex({...read, responsibility: 'pass'});
            const bits = Buffer.alloc(Math.floor(index / 8) + 1);
            bits[Math.floor(index / 8)] = 1 << (index % 8);
            const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...resource, name: 'Malformed complete evidence',
                policyData: {...data, allow: bits, deny: bits}});
            await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: owner.id});

            // The physical columns permit conflicting bits. The reader must validate
            // every stored word, even when this pair is not requested, before owner Allow.
            const result = await evaluatePermissions({resource, recipient: {accountKind: 'fullAccount', profileId: owner.id},
                context: 'ordinary', pairs: [read]});
            expect(result).toEqual({status: 'failed', reason: 'unavailable'});
        }));

        /**
         * Persist two neighboring but logically distinct Survey UUIDs under different actual owners.
         * Read the first root through lower/uppercase requests alongside its neighbor and require the deduplicated actual owner sequence.
         * For the uppercase first-root request, the neighbor's owner must remain unprotected/unavailable while its genuine owner receives protected Allow.
         */
        it('resolves an equivalent UUID spelling to its actual owner without borrowing a neighboring root', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: `abcdef${randomUUID().slice(6)}`};
            const neighbor = {...resource, resourceId: `fedcba${resource.resourceId.slice(6)}`};
            await getRootRepository(AppDataSource.manager, 'survey').insert([
                {id: resource.resourceId, title: 'Exact UUID owner', owner: {id: owner.id}},
                {id: neighbor.resourceId, title: 'Independent neighboring owner', owner: {id: actor.id}},
            ]);

            // Request both equivalent first-root spellings and a genuinely different neighbor so deduplication cannot borrow the neighbor's owner.
            const requests = [resource, {...resource, resourceId: resource.resourceId.toUpperCase()}, neighbor];
            const inputs = await withPermissionReadSnapshot(

                /**
                 * Read the exact requested first-root spellings and its distinct neighbor on the supplied held manager.
                 * Return real compiled input owners after production UUID deduplication, without selecting a case-derived survivor.
                 * Later point evaluations independently check protected ownership for the uppercase first-root request.
                 */
                manager => readCompiledPermissionSources(manager,
                    requests, actor.id, PERMISSION_WORD_COUNT * 4));
            expect(inputs.map(source => source.input.ownerProfileId)).toEqual([owner.id, actor.id]);

            // Check actual protected-owner attribution separately for the neighboring actor and the genuine owner using the same uppercase first-root reference.
            const denied = await evaluatePermissions({resource: requests[1]!, recipient: {accountKind: 'fullAccount', profileId: actor.id},
                context: 'ordinary', pairs: [read]});
            expect(denied).toMatchObject({status: 'complete', results: [{protectedOwner: false, effectiveValue: 'unavailable'}]});
            const allowed = await evaluatePermissions({resource: requests[1]!, recipient: {accountKind: 'fullAccount', profileId: owner.id},
                context: 'ordinary', pairs: [read]});
            expect(allowed).toMatchObject({status: 'complete', results: [{protectedOwner: true, effectiveValue: 'allow'}]});
        }));

        /**
         * Persist one Event policy and two accepting Packing children, then load ordinary and inspection projections on one actual snapshot.
         * Require both children to share the same deeply frozen Event facts within that load, with optional localPolicies absent from ordinary facts.
         * A directly requested Event must share its inspection facts with the corresponding child input in that later load.
         * Pure evaluation of ordinary versus inspected child facts must agree, including inherited Allow and local Inherit.
         */
        it('shares one immutable Event source across children while keeping optional inspection outside ordinary reads', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            const eventId = randomUUID();
            await AppDataSource.getRepository(Event).insert({id: eventId, title: 'Shared source Event',
                startDate: '2027-06-01', endDate: '2027-06-03', owner: {id: owner.id}});

            // Persist two actual accepting Packing children of one Event so repeated source reads can expose real shared Event object identity.
            const children: PermissionResourceReference[] = [randomUUID(), randomUUID()]
                .map(resourceId => ({resourceType: 'packing', resourceId}));
            await getRootRepository(AppDataSource.manager, 'packing').insert(children.map(child => ({id: child.resourceId,
                title: 'Shared source child', owner: {id: owner.id}, event: {id: eventId}})));
            await AppDataSource.getRepository(PermissionPersonalPolicy).save({resourceType: 'event',
                resourceId: eventId, profile: {id: actor.id}, policyData: inlinePolicyData('event', [{...read, value: 'allow'}])});
            await AppDataSource.getRepository(PermissionAcceptance).insert(children.map(child => ({...child, ...read})));

            await withPermissionReadSnapshot(

                /**
                 * Compare ordinary and optional inspection source loads for both Packing children on this one held snapshot.
                 * Inspect actual shared/frozen Event object identity, then load the directly requested Event with its children and compare that load's sharing.
                 * Finally evaluate the same child request against ordinary and inspected facts; no database policy mutation or second snapshot is created inside this callback.
                 */
                async manager => {

                    // Load ordinary and inspected child facts on the same manager; source validation stays complete while optional local inspection differs.
                    const ordinary = await loadFullPermissionSourcesForTest(children, recipient, manager, false);
                    const inspected = await loadFullPermissionSourcesForTest(children, recipient, manager);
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

                    // Within this same snapshot, request Event and children together and compare that later load's shared inspected Event facts.
                    const withEvent = await loadFullPermissionSourcesForTest([{resourceType: 'event', resourceId: eventId}, ...children], recipient, manager);
                    if (withEvent[0]!.status !== 'complete' || withEvent[1]!.status !== 'complete') {
                        throw new Error('Expected complete directly requested Event evidence');
                    }
                    expect(withEvent[0]!.facts).toBe(withEvent[1]!.facts.eventSource!.event);
                    expect(withEvent[0]!.facts.localPolicies).toBeDefined();

                    // Apply the same pure evaluator input to ordinary versus inspected facts and retain inherited Allow plus explicit local Inherit witnesses.
                    const request = {resource: children[0]!, recipient, context: 'ordinary' as const, pairs: [read],
                        localPolicy: {kind: 'audience' as const, audience: 'everyone' as const}};
                    expect(evaluatePermissionFacts(request, ordinary[0]!)).toEqual(evaluatePermissionFacts(request, inspected[0]!));
                    expect(evaluatePermissionFacts(request, ordinary[0]!)).toMatchObject({status: 'complete',
                        results: [{effectiveValue: 'allow', localSetting: {value: 'inherit'}}]});
                });
        }));

        /**
         * Seed each real historical resource encoding with mixed UUID case and an accent-expanded inactive audience.
         * Require unchanged migration refusal, explicitly correct that fixture row and convert through the real migration.
         * Canonical point/query reads retain Allow; native ASCII refuses the malformed update without altering retained data.
         */
        it.each(resourceIdentityStorage)('keeps complete case-aware source selection under $collation', withIntegrationDatabaseFixture(async encoding => {
            await withAudienceResourceStorage(encoding,

                /**
                 * Create and remove this case's real Survey/audience rows while the helper holds the selected resource text encoding.
                 * Compare actual historical refusal with canonical point/query qualification and native malformed-write rejection.
                 * The inner finally removes its exact headers/root before the outer helper restores retained column and row evidence, including after assertion failure.
                 */
                async runner => {
                    const owner = await persistIntegrationProfile();
                    const actor = await persistIntegrationProfile();
                    const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
                    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: `abcdef${randomUUID().slice(6)}`};

                    // Record exact audience header IDs for cleanup before the encoding helper verifies all preexisting rows unchanged.
                    const headers: number[] = [];
                    await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                        title: 'Physical candidate identity', owner: {id: owner.id}});
                    try {

                        // Retain actual historical case variants before conversion, including inactive policies.
                        const everyone = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource,
                            resourceId: resource.resourceId.toUpperCase(), audience: 'everyone', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])});
                        headers.push(everyone.id);
                        const inactive = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource,
                            resourceId: `AbCdEf${resource.resourceId.slice(6)}`, audience: 'guest', policyData: inlinePolicyData('survey', [{...read, value: 'deny'}])});
                        headers.push(inactive.id);
                        // Every legacy encoding must preserve malformed evidence and refuse before mutation.
                        await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id,
                            {resourceId: `á${resource.resourceId.slice(1)}`});
                        await expectPermissionIdentityMigrationRefusal(runner);
                        await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id,
                            {resourceId: `AbCdEf${resource.resourceId.slice(6)}`});

                        // Real conversion precedes native UUID source reads, including inactive policies.
                        await migratePermissionIdentityFixture(runner);
                        const request = {resource, recipient, context: 'ordinary' as const, pairs: [read]};
                        const selection = {resourceType: 'survey' as const, recipient, context: 'ordinary' as const, requiredPairs: [read]};

                        /** Restrict the native authorization relation to this actual converted Survey. */
                        const scope: PermissionQueryScope = query => query
                            .where(`${query.alias}.id = :selectedRootId`, {selectedRootId: resource.resourceId});
                        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                        expect(await withPermissionQuery(selection, scope,

                            /** Count only rows admitted after complete source qualification. */
                            query => query.getCount())).toEqual({status: 'complete', value: 1});
                        const retainedPolicy = await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: inactive.id});
                        await expect(AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id,
                            {resourceId: `á${resource.resourceId.slice(1)}`})).rejects.toThrow();
                        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: inactive.id})).toEqual(retainedPolicy);
                        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                        expect(await withPermissionQuery(selection, scope,

                            /** Confirm failed malformed writes did not remove the healthy source. */
                            query => query.getCount())).toEqual({status: 'complete', value: 1});
                    } finally {

                        // Delete only the inserted headers and root before restoring the original audience reference column and retained source rows.
                        if (headers.length) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(headers);
                        await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
                    }
                });
        }), 30_000);
        describe('Group identity witnesses',

            /**
             * Register canonical malformed-Group checks and separate historical Group collision witnesses.
             * Historical cases retain exact original metadata and rows; canonical cases use the initialized target columns directly.
             * Conversion refuses competing owners unchanged; valid canonical cases compare compiled/direct/batch/relational
             * and explicit roster paths without a runtime storage fallback or a global source blocker.
             */
            () => {
                beforeEach(withIntegrationDatabaseFixture(

                    /** Confirm native canonical parent and member columns before any ordinary Group corruption. */
                    async function requireCanonicalGroupStorage() {
                        const runner = AppDataSource.createQueryRunner();
                        try {
                            await runner.connect();
                            for (const [table, column] of [['permission_groups', 'id'], ['permission_group_members', 'group_id']] as const) {
                                expect(await readPermissionIdentityColumnStorage(runner, table, column))
                                    .toMatchObject({type: 'varchar(36)', charset: 'ascii', collation: 'ascii_general_ci', nullable: 'NO'});
                            }
                        } finally {
                            await runner.release();
                        }
                    }));


                /**
                 * Under actual canonical ASCII Group/member columns, insert an empty Group ID and a valid physical FK from the root owner.
                 * The selected matrix row supplies either no explicit cells or one Allow cell, so an empty policy cannot hide malformed identity.
                 * Both direct and scoped relational paths must report incomplete evidence before protected owner Allow; finally remove the malformed Group and root.
                 */
                it.each(['without cells', 'with an Allow cell'] as const)('refuses an empty physical Group ID %s before owner authority', withIntegrationDatabaseFixture(async scope => {


                    const owner = await persistIntegrationProfile();
                    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
                    const recipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
                    await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                        title: 'Empty physical group source', owner: {id: owner.id}});
                    try {

                        // Empty ASCII is physically representable in canonical storage; empty policy cells cannot hide its malformed identity.
                        await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: '', name: 'Empty retained identity',
                            policyData: inlinePolicyData('survey', scope === 'with an Allow cell' ? [{...read, value: 'allow'}] : [])});
                        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: '', profileId: owner.id});

                        // Challenge both point and scoped relational evaluation before protected owner authority can hide the empty physical Group.
                        const direct = await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]});
                        const relational = await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},

                            /**
                             * Restrict the supplied candidate query to this malformed empty-Group Survey using its existing bound ID predicate.
                             * Return the same builder during synchronous query capture, before admitted asynchronous source evaluation.
                             * This callback defines candidate scope only; recipient evidence validation and the protected count action remain separate.
                             */
                            query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId}),

                            /**
                             * Count the actual relation admitted by normalized source authorization for the malformed empty Group refusal.
                             * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                             * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                             */
                            query => query.getCount());
                        expect.soft(direct).toEqual({status: 'failed', reason: 'incomplete'});
                        expect.soft(relational).toEqual({status: 'failed', reason: 'incomplete'});
                    } finally {

                        // Remove the exact malformed Group and its root after the canonical runtime checks.
                        await AppDataSource.getRepository(PermissionGroup).delete({id: ''});
                        await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
                    }
                }));

                /**
                 * Persist the exact selected opaque or whitespace Group ID with a genuine direct member and Allow frame on canonical ASCII storage.
                 * Require the raw compiled reader to reject its scope and both point/relational evaluation to return incomplete.
                 * Reread the same retained physical identity/name before finally deleting it and the root; no UUID coercion or survivor selection is accepted.
                 */
                it.each(['opaque:retained-group', ' '])('refuses a non-UUID Group identity %j without changing its evidence', withIntegrationDatabaseFixture(async groupId => {


                    const owner = await persistIntegrationProfile();
                    const actor = await persistIntegrationProfile();
                    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
                    const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
                    await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                        title: 'Malformed selected group identity', owner: {id: owner.id}});
                    try {

                        // Persist the exact selected non-UUID text and genuine direct membership, then observe real compiled scope rejection without rewriting retained evidence.
                        await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: groupId, name: 'Retained opaque identity',
                            policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])});
                        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId, profileId: actor.id});
                        await expect(withPermissionReadSnapshot(

                            /**
                             * Read the selected actor's actual compiled source containing this opaque or whitespace Group ID.
                             * Pass the current finite byte extent on the supplied snapshot manager and return the actual rejection unchanged.
                             * The case separately rereads physical evidence; this callback does not normalize an invalid Group into a UUID.
                             */
                            manager => readCompiledPermissionSources(manager,
                                [resource], actor.id, PERMISSION_WORD_COUNT * 4))).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                        expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]}))
                            .toEqual({status: 'failed', reason: 'incomplete'});
                        expect(await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},

                            /**
                             * Restrict the supplied candidate query to this opaque/whitespace-Group Survey using its existing bound ID predicate.
                             * Return the same builder during synchronous query capture, before admitted asynchronous source evaluation.
                             * This callback defines candidate scope only; recipient evidence validation and the protected count action remain separate.
                             */
                            query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId}),

                            /**
                             * Count the actual relation admitted by normalized source authorization for the retained opaque/whitespace Group refusal.
                             * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                             * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                             */
                            query => query.getCount()))
                            .toEqual({status: 'failed', reason: 'incomplete'});

                        // Reread the physical opaque/whitespace identity and name unchanged before deleting this exact fixture.
                        expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId}))
                            .toMatchObject({id: groupId, name: 'Retained opaque identity'});
                    } finally {

                        // Remove this exact malformed Group and its Survey after its canonical runtime checks.
                        await AppDataSource.getRepository(PermissionGroup).delete({id: groupId});
                        await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
                    }
                }));

                /**
                 * Persist two independent UUID Group owners and join the same recipient to both Allow policies.
                 * Require both winning sources and the selected first Group's local Allow, then change only the second Group to Deny under the real locked writer.
                 * Detailed local inspection must retain the first Allow separately from the second Deny while effective evaluation/count deny the recipient.
                 * Finally delete both exact Groups and their root, preserving separate identity and policy lifetimes throughout.
                 */
                it('keeps distinct UUID Groups independent through membership, local settings and effective Deny ties', withIntegrationDatabaseFixture(async () => {

                    const owner = await persistIntegrationProfile();
                    const actor = await persistIntegrationProfile();
                    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
                    const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};

                    // Keep two genuine UUID owners independent so local settings can remain distinct even when effective winning values later differ.
                    const firstGroupId = randomUUID();
                    const secondGroupId = randomUUID();
                    await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                        title: 'Distinct UUID group subjects', owner: {id: owner.id}});
                    try {
                        await AppDataSource.getRepository(PermissionGroup).insert([
                            {...resource, id: firstGroupId, name: 'First UUID source', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])},
                            {...resource, id: secondGroupId, name: 'Second UUID source', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])},
                        ]);
                        await AppDataSource.getRepository(PermissionGroupMember).insert([
                            {groupId: firstGroupId, profileId: actor.id}, {groupId: secondGroupId, profileId: actor.id},
                        ]);


                        // Inspect the first Group's explicit local Allow and both effective winning sources before changing either policy.
                        const request = {resource, recipient, context: 'access' as const, pairs: [read],
                            localPolicy: {kind: 'group' as const, groupId: firstGroupId}};
                        const selection = {resourceType: 'survey' as const, recipient, context: 'ordinary' as const, requiredPairs: [read]};

                        /**
                         * Bind the candidate relation to this exact Survey while comparing two genuinely distinct UUID Group sources.
                         * Return the supplied builder so relational evaluation can observe the subsequent locked policy change on the same intended root.
                         * This scope neither joins a roster nor computes the expected Allow/Deny result.
                         */
                        const scope: PermissionQueryScope = query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId});
                        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow',
                                localSetting: {policy: {groupId: firstGroupId}, value: 'allow'}, winners: expect.arrayContaining([
                                    expect.objectContaining({policy: {kind: 'group', groupId: firstGroupId}}),
                                    expect.objectContaining({policy: {kind: 'group', groupId: secondGroupId}}),
                                ])}]});
                        expect(await withPermissionQuery(selection, scope,

                            /**
                             * Count the actual relation admitted by normalized source authorization for both independent Groups before the second becomes Deny.
                             * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                             * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                             */
                            query => query.getCount())).toEqual({status: 'complete', value: 1});

                        // One Group's Deny remains independent of the other's local Allow.
                        await withLockedPermissionWrite(resource, [],

                            /**
                             * Write only the second selected Group's sparse Deny cell through the real policy merge/compiler on the supplied locked manager.
                             * The surrounding owner supplies root serialization and transaction completion; this callback preserves the first Group and membership rows.
                             * Return the actual writer promise so subsequent source reads observe a committed change rather than a test-assembled policy.
                             */
                            manager => writePermissionGroupDecisions(manager, resource,
                                secondGroupId, [{...read, value: 'deny'}]));
                        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable',
                                localSetting: {policy: {groupId: firstGroupId}, value: 'allow'}, winners: [{policy: {kind: 'group', groupId: secondGroupId}}]}]});
                        expect(await evaluatePermissions({...request, localPolicy: {kind: 'group', groupId: secondGroupId}}))
                            .toMatchObject({status: 'complete', results: [{localSetting: {policy: {groupId: secondGroupId}, value: 'deny'}}]});
                        expect(await withPermissionQuery(selection, scope,

                            /**
                             * Count the actual relation admitted by normalized source authorization for the same root after the second Group becomes Deny.
                             * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                             * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                             */
                            query => query.getCount())).toEqual({status: 'complete', value: 0});
                    } finally {

                        // Remove both exact independent Group owners and their Survey after success or failure.
                        await AppDataSource.getRepository(PermissionGroup).delete([firstGroupId, secondGroupId]);
                        await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
                    }
                }));
                describe('historical Group collisions',

                    /** Preserve complete historical collision evidence before testing converted, independent Group owners. */
                    () => {
                        let identityRunner: QueryRunner;
                        let restoreIdentity: TestValueFactory<Promise<void>> | undefined;
                        beforeEach(

                            /**
                             * Register and await the named binary Group/member encoding preparation before these identity cases run.
                             * Retain its connected runner and exact restoration callback for this nested suite.
                             * The preparation owner handles setup failure; this hook does not substitute storage queries or bypass the disposable-schema guard.
                             */
                            async () => {
                                await withIntegrationDatabaseFixture(

                                    /**
                                     * Connect a suite-owned runner and prepare the actual Group/member UUID columns with binary UTF-8 text storage.
                                     * The shared fixture owner validates the disposable schema and real FK relationships, captures retained rows/metadata
                                     * and returns the restoration callback used by this binary-identity suite. Setup failure attempts runner release before propagating;
                                     * if release also rejects, that rejection propagates instead of the earlier preparation error.
                                     * The surrounding tracked setup hook owns the complete preparation lifetime and creates no malformed Group itself.
                                     */
                                    async function prepareGroupEncoding() {
                                        restoreIdentity = undefined;
                                        identityRunner = AppDataSource.createQueryRunner();
                                        try {
                                            await identityRunner.connect();

                                            // Prepare binary Group/member columns through the shared guarded FK fixture and retain its exact restoration closure.
                                            restoreIdentity = await preparePermissionIdentityTextStorage(identityRunner, 'utf8mb4_bin');
                                        } catch (error) {

                                            // Encoding preparation failed; attempt release before propagating that setup failure.
                                            await identityRunner.release();
                                            throw error;
                                        }
                                    })();
                            });
                        afterEach(

                            /**
                             * Drain the binary identity cases before invoking their captured physical restoration through the fixture tracker.
                             * Finally release the owned runner if it still exists and is held, including when restoration rejects.
                             * Restoration failures remain hook failures; no malformed row is silently selected as a survivor or rewritten by this callback.
                             */
                            async () => {
                                await drainIntegrationDatabaseFixtures();
                                try {

                                    // Restore the exact binary fixture definitions, foreign keys and retained rows while its runner is held.
                                    if (restoreIdentity) await withIntegrationDatabaseFixture(restoreIdentity)();
                                } finally {

                                    // An encoding restoration rejection must still reach this runner release attempt.
                                    if (identityRunner && !identityRunner.isReleased) await identityRunner.release();
                                }
                            });

                        /**
                         * Retain each same-root/two-root/empty/child-Event collision graph through exact migration refusal.
                         * Replace only this fixture's known companion with an independent UUID, migrate, and prove native duplicate rejection.
                         * Compare literal point/batch/query grants and complete editor/current rosters, retaining first-root isolation and independent owner authority.
                         */
                        it.each(['same resource', 'different selected resources', 'empty groups', 'child and Event'] as const)('refuses competing binary group spellings at %s', withIntegrationDatabaseFixture(async scope => {

                            const owner = await persistIntegrationProfile();
                            const actor = await persistIntegrationProfile();
                            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};

                            // Build exactly the selected same-root, two-root, empty-policy or real child/Event source graph; only selected physical owners may conflict.
                            const linked = scope === 'child and Event';
                            const first: PermissionResourceReference = {resourceType: linked ? 'packing' : 'survey', resourceId: randomUUID()};
                            const second = linked ? {resourceType: 'event' as const, resourceId: randomUUID()}
                                : scope !== 'different selected resources' ? first : {...first, resourceId: randomUUID()};
                            const resources = linked || first === second ? [first] : [first, second];
                            const storedResources = linked ? [first, second] : resources;
                            const groupId = `abcdef${randomUUID().slice(6)}`;
                            const companion = groupId.toUpperCase();
                            const independentGroupId = randomUUID();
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

                                // Both memberships use the same actor, so their composite key collides before the parent key.
                                await expectPermissionIdentityMigrationRefusal(identityRunner, 'UUID migration refused colliding key permission_group_members.PRIMARY');

                                // Only this fixture retires its known competing row and seeds a different UUID owner.
                                // The production migration must neither choose a survivor nor merge those histories.
                                await AppDataSource.getRepository(PermissionGroup).delete(companion);
                                await AppDataSource.getRepository(PermissionGroup).insert({...second, id: independentGroupId,
                                    name: 'Independent canonical Group', policyData: inlinePolicyData(second.resourceType,
                                        scope === 'empty groups' ? [] : [{...(scope === 'same resource' ? read : description), value: 'deny'}])});
                                await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: independentGroupId, profileId: actor.id});
                                await migratePermissionIdentityFixture(identityRunner);
                                const beforeDuplicate = await snapshotMigrationDatabase(identityRunner);
                                await expect(AppDataSource.getRepository(PermissionGroup).insert({...first, id: companion,
                                    name: 'Rejected canonical duplicate', policyData: inlinePolicyData(first.resourceType)}))
                                    .rejects.toBeInstanceOf(QueryFailedError);
                                expect(await snapshotMigrationDatabase(identityRunner)).toEqual(beforeDuplicate);

                                // Evaluate only the converted selected graph and retain complete editor/current projections.
                                const requests = resources.map(resource => ({resource, context: 'ordinary' as const, pairs: [read, description]}));
                                const batch = await evaluatePermissionBatch({recipient, requests});
                                const relational = await withPermissionQuery({resourceType: first.resourceType, recipient, context: 'ordinary', requiredPairs: [read]},

                                    /**
                                     * Restrict the supplied candidate query to only the actual resource IDs in this competing-Group selection using its existing bound ID predicate.
                                     * Return the same builder during synchronous query capture, before admitted asynchronous source evaluation.
                                     * This callback defines candidate scope only; recipient evidence validation and the protected count action remain separate.
                                     */
                                    query => query.where(`${query.alias}.id IN (:...selectedIds)`, {selectedIds: resources.map(resource => resource.resourceId)}),

                                    /**
                                     * Count the actual relation admitted by normalized source authorization for the actually selected competing-Group resource graph.
                                     * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                                     * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                                     */
                                    query => query.getCount());
                                const firstRead = scope === 'same resource' || scope === 'empty groups' ? 'unavailable' : 'allow';
                                // Literal fixture policy placement determines these grants independently of the reader.
                                const expectedEntries = resources.map(function expectedScopeGrant(_resource, index) {
                                    return {results: [{effectiveValue: index === 0 ? firstRead : 'unavailable'}, {effectiveValue: 'unavailable'}]};
                                });
                                expect.soft(batch).toMatchObject({status: 'complete', entries: expectedEntries});
                                expect.soft(relational).toEqual({status: 'complete', value: firstRead === 'allow' ? 1 : 0});
                                for (const [index, resource] of resources.entries()) {
                                    expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read, description]}))
                                        .toMatchObject({status: 'complete', results: [{effectiveValue: index === 0 ? firstRead : 'unavailable'},
                                                {effectiveValue: 'unavailable'}]});
                                }
                                const access = await readPermissionAccess(storedResources, PERMISSION_WORD_COUNT * 4);
                                const selectedGroupIds: string[] = [];
                                for (const source of access) {
                                    for (const group of source.groups) selectedGroupIds.push(group.id);
                                }
                                expect(selectedGroupIds.sort()).toEqual([groupId, independentGroupId].sort());
                                const current = await AppDataSource.transaction(

                                        /**
                                         * Read current complete Access evidence for the single selected root on this actual transaction manager.
                                         * Pass the finite compiled byte extent to the production current reader without acquiring a second connection.
                                         * Compare that actual current projection with the independent ordinary Access snapshot.
                                         */
                                        manager => readCurrentPermissionAccess(manager, first, PERMISSION_WORD_COUNT * 4));
                                expect(current).toEqual(access.find(source => source.resource.resourceType === first.resourceType
                                    && source.resource.resourceId === first.resourceId));
                                if (!linked && resources.length > 1) {

                                    // Limit a fresh request to the independent first root; a companion belonging solely to another unselected resource cannot block or leak into it.
                                    const single = await evaluatePermissions({resource: first, recipient, context: 'ordinary', pairs: [read, description]});
                                    expect(single).toMatchObject({status: 'complete', results: [
                                            {effectiveValue: 'allow'}, {effectiveValue: 'unavailable'},
                                        ]});
                                    expect(await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},

                                        /**
                                         * Restrict the supplied candidate query to only the independent first root outside the competing selection using its existing bound ID predicate.
                                         * Return the same builder during synchronous query capture, before admitted asynchronous source evaluation.
                                         * This callback defines candidate scope only; recipient evidence validation and the protected count action remain separate.
                                         */
                                        query => query.where(`${query.alias}.id = :selectedId`, {selectedId: first.resourceId}),

                                        /**
                                         * Count the actual relation admitted by normalized source authorization for the isolated first root outside the competing resource selection.
                                         * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                                         * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                                         */
                                        query => query.getCount()))
                                        .toEqual({status: 'complete', value: 1});
                                }

                                // The independent owner is not a member of these direct Groups and retains protected ownership.
                                const unaffected = {accountKind: 'fullAccount' as const, profileId: owner.id};
                                expect(await evaluatePermissionBatch({recipient: unaffected, requests})).toMatchObject({status: 'complete'});
                                expect(await withPermissionQuery({resourceType: first.resourceType, recipient: unaffected, context: 'ordinary', requiredPairs: [read]},

                                    /**
                                     * Restrict the supplied candidate query to the same selected graph for its unaffected actual owner using its existing bound ID predicate.
                                     * Return the same builder during synchronous query capture, before admitted asynchronous source evaluation.
                                     * This callback defines candidate scope only; recipient evidence validation and the protected count action remain separate.
                                     */
                                    query => query.where(`${query.alias}.id IN (:...selectedIds)`, {selectedIds: resources.map(resource => resource.resourceId)}),

                                    /**
                                     * Count the actual relation admitted by normalized source authorization for the independent root owner across the selected graph.
                                     * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                                     * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                                     */
                                    query => query.getCount())).toEqual({status: 'complete', value: resources.length});
                            } finally {

                                // Delete both physical owners before restoring the original Group/member storage;
                                // restoration must never select a survivor or rekey retained data.
                                await AppDataSource.getRepository(PermissionGroup).delete([groupId, companion, independentGroupId]);
                                for (const resource of storedResources) await getRootRepository(AppDataSource.manager, resource.resourceType).delete(resource.resourceId);
                            }
                        }), 30_000);
                        });
            });

        describe('CI Group membership witnesses',

            /**
             * Register case-insensitive Group membership witnesses over actual retained text parent/child columns.
             * Cases distinguish the database's accent-equivalent FK acceptance from the application's UUID-value identity contract,
             * then compare recipient-selected evidence with explicit complete rosters. The setup/teardown retain one owned runner and exact restoration;
             * the definition neither broadens ordinary recipient inspection nor repairs runtime evidence.
             */
            () => {
                let identityRunner: QueryRunner;
                let restoreIdentity: TestValueFactory<Promise<void>> | undefined;
                beforeEach(

                    /**
                     * Register and await the named CI Group/member text-encoding fixture on its own held runner.
                     * Retain the returned restoration function before either case inserts accent-expanded raw FK evidence.
                     * Actual schema/FK qualification remains in the shared fixture owner, with setup failure propagated through this hook.
                     */
                    async () => {
                        await withIntegrationDatabaseFixture(

                            /**
                             * Connect this suite's runner and prepare actual Group/member UUID columns under utf8mb4_general_ci.
                             * Capture the shared physical fixture's restoration callback so accent-expanded FK references can be tested without changing runtime identity rules.
                             * Setup failure attempts release before propagating; the tracked beforeEach awaits preparation, while individual cases own their inserted roots and members.
                             * A release rejection replaces the earlier preparation error at this existing cleanup boundary.
                             */
                            async function prepareGroupEncoding() {
                                restoreIdentity = undefined;
                                identityRunner = AppDataSource.createQueryRunner();
                                try {
                                    await identityRunner.connect();

                                    // Prepare actual CI Group/member columns so raw accent-equivalent FKs can be compared with strict application UUID identity.
                                    restoreIdentity = await preparePermissionIdentityTextStorage(identityRunner, 'utf8mb4_general_ci');
                                } catch (error) {

                                    // CI preparation failed; attempt runner release before rethrowing the setup error.
                                    await identityRunner.release();
                                    throw error;
                                }
                            })();
                    });
                afterEach(

                    /**
                     * Drain the CI membership cases and await their tracked exact column/FK/row restoration.
                     * Attempt release of the retained runner in finally so restoration rejection cannot skip that release attempt.
                     * A release rejection replaces an earlier restoration failure; this hook certifies no removal of a row that its case failed to delete.
                     */
                    async () => {
                        await drainIntegrationDatabaseFixtures();
                        try {

                            // Restore the original CI fixture definitions, foreign keys and retained rows on the same held runner.
                            if (restoreIdentity) await withIntegrationDatabaseFixture(restoreIdentity)();
                        } finally {

                            // Release remains an attempted final action even when actual physical restoration rejects.
                            if (identityRunner && !identityRunner.isReleased) await identityRunner.release();
                        }
                    });

                /**
                 * Under actual CI text columns, persist a valid UUID Group and an accent-expanded member FK accepted by the physical collation.
                 * Require exact no-write migration refusal despite that native legacy FK success.
                 * Correct only the fixture FK, convert, and require native ASCII rejection plus complete Allow with the exact Group winner.
                 * Finally remove the actual Group and root before the suite restores physical storage.
                 */
                it('refuses an accent-expanded Group membership FK before accepting the actual UUID parent', withIntegrationDatabaseFixture(async () => {

                    const owner = await persistIntegrationProfile();
                    const actor = await persistIntegrationProfile();
                    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
                    const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
                    const parentId = `abcdef${randomUUID().slice(6)}`;
                    const aliasId = `á${parentId.slice(1)}`;
                    await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                        title: 'Exact UUID Group reference', owner: {id: owner.id}});
                    try {

                        // Insert a genuine UUID parent and the accent-expanded raw member reference accepted by the actual CI FK before application evaluation.
                        await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: parentId, name: 'Real UUID owner',
                            policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])});
                        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: aliasId,
                            profileId: actor.id});
                        await expectPermissionIdentityMigrationRefusal(identityRunner, 'UUID migration refused unrepresentable evidence');
                        await AppDataSource.getRepository(PermissionGroupMember)
                            .update({groupId: aliasId, profileId: actor.id}, {groupId: parentId});
                        await migratePermissionIdentityFixture(identityRunner);
                        const canonical = await snapshotMigrationDatabase(identityRunner);
                        await expect(AppDataSource.getRepository(PermissionGroupMember)
                            .update({groupId: parentId, profileId: actor.id}, {groupId: aliasId}))
                            .rejects.toBeInstanceOf(QueryFailedError);
                        expect(await snapshotMigrationDatabase(identityRunner)).toEqual(canonical);
                        const request = {resource, recipient, context: 'ordinary' as const, pairs: [read]};
                        const selection = {resourceType: 'survey' as const, recipient, context: 'ordinary' as const, requiredPairs: [read]};

                        /**
                         * Bind the supplied candidate query to the Survey whose real Group FK is challenged by an accent-expanded reference.
                         * Return the same builder before snapshot source work waits; the authorizer qualifies evidence before admitting the count action.
                         * The predicate supplies no membership repair or permission decision of its own.
                         */
                        const scope: PermissionQueryScope = query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId});

                        // Canonical storage rejects the unrepresentable FK before mutation; runtime evidence
                        // retains the genuine parent and its precise Group winner without any UUID conversion query.
                        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow',
                                winners: [{policy: {kind: 'group', groupId: parentId}}]}]});
                        expect(await withPermissionQuery(selection, scope,

                            /**
                             * Count the actual relation admitted by normalized source authorization for the genuine member FK after its exact fixture repair.
                             * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                             * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                             */
                            query => query.getCount())).toEqual({status: 'complete', value: 1});
                    } finally {

                        // Delete the actual UUID Group owner and Survey so suite restoration sees the original retained row set.
                        await AppDataSource.getRepository(PermissionGroup).delete({id: parentId});
                        await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
                    }
                }), 30_000);

                /**
                 * Persist two Groups joined to the actor and an outsider's accent-expanded raw FK to the second physical parent.
                 * Observe the real legacy join and exact migration refusal, then correct only the fixture FK and convert.
                 * Native ASCII rejects renewed corruption unchanged; ordinary actor Allow and outsider exclusion remain independent.
                 * Both full editor/current rosters expose the outsider under the empty second Group alone; finally remove Groups/root.
                 */
                it('checks full Group rosters against UUID parents without inspecting unrelated recipient sources', withIntegrationDatabaseFixture(async () => {
                    const runner = identityRunner;

                    const owner = await persistIntegrationProfile();
                    const actor = await persistIntegrationProfile();
                    const outsider = await persistIntegrationProfile();
                    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
                    const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};

                    // Keep the actor's two valid Group memberships separate from the outsider's malformed raw FK to the second physical parent.
                    const firstParent = randomUUID();
                    const secondParent = `abcdef${randomUUID().slice(6)}`;
                    const malformedReference = `á${secondParent.slice(1)}`;
                    await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                        title: 'Actual full-roster Group parent witness', owner: {id: owner.id}});
                    try {
                        await AppDataSource.getRepository(PermissionGroup).insert([
                            {...resource, id: firstParent, name: 'First UUID parent', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])},
                            {...resource, id: secondParent, name: 'Second UUID parent', policyData: inlinePolicyData('survey')},
                        ]);
                        await AppDataSource.getRepository(PermissionGroupMember).insert([
                            {groupId: firstParent, profileId: actor.id}, {groupId: secondParent, profileId: actor.id},
                            {groupId: malformedReference, profileId: outsider.id},
                        ]);

                        // Observe the actual database join retaining the accent-expanded child ID beside its genuine physical parent; do not infer it from collation labels alone.
                        expect(await runner.query(`SELECT member.group_id AS childId, parent.id AS parentId
                    FROM permission_group_members member JOIN permission_groups parent ON parent.id = member.group_id
                    WHERE member.profile_id = ?`, [outsider.id])).toEqual([{childId: malformedReference, parentId: secondParent}]);
                        await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                        await AppDataSource.getRepository(PermissionGroupMember).update({groupId: malformedReference, profileId: outsider.id}, {groupId: secondParent});
                        await migratePermissionIdentityFixture(runner);
                        const canonical = await snapshotMigrationDatabase(runner);
                        await expect(AppDataSource.getRepository(PermissionGroupMember)
                            .update({groupId: secondParent, profileId: outsider.id}, {groupId: malformedReference}))
                            .rejects.toBeInstanceOf(QueryFailedError);
                        expect(await snapshotMigrationDatabase(runner)).toEqual(canonical);

                        // Ordinary recipient reads use only that actor's memberships; full rosters remain a separate projection.
                        expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]}))
                            .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                        expect(await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},

                            /**
                             * Restrict the supplied candidate query to only the actor's actual full-roster witness Survey using its existing bound ID predicate.
                             * Return the same builder during synchronous query capture, before admitted asynchronous source evaluation.
                             * This callback defines candidate scope only; recipient evidence validation and the protected count action remain separate.
                             */
                            query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId}),

                            /**
                             * Count the actual relation admitted by normalized source authorization for the actor whose source excludes the outsider's malformed membership.
                             * Use the query supplied on the authorizer's held manager and return its real getCount promise unchanged.
                             * The enclosing case owns its explicit expected count/failure; this action neither bypasses source qualification nor treats refusal as an empty success.
                             */
                            query => query.getCount()))
                            .toEqual({status: 'complete', value: 1});

                        // The outsider belongs only to an empty second Group. Their real membership cannot borrow
                        // the actor's first-Group Allow, and ordinary actor reads never need the complete roster.
                        expect(await evaluatePermissions({resource, recipient: {...recipient, profileId: outsider.id}, context: 'ordinary', pairs: [read]}))
                            .toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
                        expect(await withPermissionQuery({resourceType: 'survey', recipient: {...recipient, profileId: outsider.id},
                            context: 'ordinary', requiredPairs: [read]},

                            /** Keep the outsider's relational scope on this exact Survey; another member's Allow remains unrelated authority. */
                            query => query.where(`${query.alias}.id = :outsiderRoot`, {outsiderRoot: resource.resourceId}),

                            /** Count only rows admitted by the outsider's empty second Group, independently of the actor's point result. */
                            query => query.getCount())).toEqual({status: 'complete', value: 0});

                        // Complete editor/current rosters must still expose the outsider under the second parent alone.
                        for (const access of [
                            (await readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4))[0]!,
                            await AppDataSource.transaction(

                                /**
                                 * Reload the same actual current Access projection after the fixture's raw member FK was repaired to its genuine UUID parent.
                                 * Use the supplied manager and current finite byte bound, returning full actual Group rosters for independent membership assertions.
                                 * This callback performs no second repair and does not replace the separate ordinary snapshot projection.
                                 */
                                manager => readCurrentPermissionAccess(manager, resource, PERMISSION_WORD_COUNT * 4))]) {
                            expect(access.groups.find(group => group.id === secondParent)!.memberProfileIds).toContain(outsider.id);
                            expect(access.groups.find(group => group.id === firstParent)!.memberProfileIds).not.toContain(outsider.id);
                        }
                    } finally {

                        // Remove both actual Group owners and the root before restoring the suite's original columns, foreign keys and retained rows.
                        await AppDataSource.getRepository(PermissionGroup).delete([firstParent, secondParent]);
                        await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
                    }
                }), 30_000);
            });

    });
