/**
 * Exercises prepared normalized permission Save over real source rows, identity coordination and transactions.
 * A Survey outside the first operational hosts witnesses universal personal/audience/Group administration;
 * additional real Event/Packing roots protect independent association consent. Cases retain header identity,
 * empty policies, responsibility-scoped comparisons, whole member sets and atomic rejection across components.
 * Adverse paths include unauthorized carried decisions, proposed self-grants, stale components, revocation
 * behind real source locks and mismatched Guest control. Fixture grants use the actual canonical/compiled
 * writer. These direct operations do not activate later routes/UI or replace active legacy authorization.
 * Guarded setup admits the disposable schema; drain hooks await registered case callbacks before teardown,
 * while each concurrent schedule remains responsible for settling its separately started child commands.
 */

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import type {PermissionCell, PermissionResourceReference, PermissionPolicyMutation} from '../../src/types/server/PermissionTypes';

import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import * as entityAdminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {
    readPermissionAccess, withLockedPermissionWrite,
} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/evaluation/compilation';
import {createPermissionGroup, writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {replacePermissionGroupMembers} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {readPermissionGroupEdit, readPermissionPolicyEdit} from '../../src/backend/modules/permissions/delivery/access';
import {savePermissionAdministration} from '../../src/backend/modules/permissions/management/commands';
import {
    changePermissionAssociation, readPermissionAssociation, readPermissionInheritance, replacePermissionInheritance,
} from '../../src/backend/modules/event/linkage';
import {readPermissionListMetadata, savePermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {createPermissionListItem, deletePermissionListItem} from '../../src/backend/modules/lists/management/itemCommands';
import {setPermissionListSelfAssignment} from '../../src/backend/modules/lists/management/commands';
import {
    copyManagedPermissionLink, createManagedPermissionLink, discontinueManagedPermissionLink,
    editManagedPermissionLink, listManagedPermissionLinks,
} from '../../src/backend/modules/permissions/management/links';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {isProfileReferenceDiscoveryQuery, pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const sharing: PermissionCell = {...reading, responsibility: 'share'};
const description: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};
let actors: readonly Profile[];

/**
 * Project this fixture's persisted account Profile and existing User relation into the Save operation's actor input.
 * Keep the exact Profile so real source admission can compare its controlling identity and resource rights.
 * No Session record, login request or alternative permission result is created; Guest cases construct their
 * separate actual Guest branch explicitly.
 */
function actor(profile: Profile) {
    return {profile, auth: {user: profile.user!}};
}

/**
 * Create a genuine independent Survey root using the file's immutable owner/manager/subject account cohort.
 * Those actual account/Profile relationships never change in these cases; policy, Group and association facts
 * remain scoped to fresh per-case roots. Return real identities without seeding any permission decision.
 * Cases prepare their own grants through the production writer and never share authorization state.
 */
async function fixture() {
    const [owner, manager, subject] = actors;
    const root = await getRootRepository(AppDataSource.manager, 'survey').save({id: randomUUID(), owner: {id: owner.id}, title: 'P4 guarded administration'});
    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: root.id};
    return {owner, manager, subject, resource};
}

/**
 * Write the supplied personal decision changes for a real Profile under the existing normalized source writer.
 * Declare that exact Profile reference before source locking and reuse the same transaction manager for
 * canonical/compiled persistence. The helper grants only explicit fixture cells and supplies no mocked
 * authority to a later Save or substitute identity/transaction implementation.
 */
async function grant(resource: PermissionResourceReference, profile: Profile, changes: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, [profile.id],

        /**
         * Write the supplied personal decision changes using the actual transaction manager after the root/Profile locks are held.
         * The enclosing helper declares that target Profile before entry, and this callback delegates canonical/compiled
         * persistence without consulting proposed changes as authority. Return the real write promise so commit or
         * rollback remains with the existing locked-write owner and failures propagate to fixture preparation.
         */
        transaction =>
            writePermissionDecisions(transaction, resource, {kind: 'personal', profileId: profile.id}, changes));
}

/**
 * Invoke the actual normalized administration command for this resource and persisted account actor.
 * Forward the supplied policy mutation list unchanged and explicitly leave Group commands empty.
 * The command still owns current authority, comparisons, source locks, atomic persistence and failures;
 * this helper does not bypass a rejected component or reinterpret its response.
 */
async function save(resource: PermissionResourceReference, profile: Profile, policies: readonly PermissionPolicyMutation[]) {
    return savePermissionAdministration({resource, session: actor(profile), policies, groups: []});
}

/**
 * Register prepared normalized permission-administration commands against real canonical and compiled source rows.
 * Cases protect atomic decision changes, independent management/Share/Use qualification, association consent,
 * current component comparisons, complete Group maintenance and actual lock-time revocation checks.
 * This group defines prepared commands without activating production routes or converting legacy grants.
 * Tracked callbacks and surrounding hooks own database preparation and teardown; cases retain their current command schedules.
 */
describe('guarded normalized permission administration', () => {
    beforeAll(

        /**
         * Initialize the guarded disposable entity schema through the tracked integration lifetime owner.
         * Await actual setup under the unchanged hook budget; cases later create independent roots and source rows.
         * This hook installs no policy, evaluator replacement or normalized runtime activation.
         */
        async () => {
            await withIntegrationDatabaseFixture(async () => {
                await initializeIntegrationDatabase();

                // Account control is immutable here. Reuse real identities while each case owns fresh resource state.
                actors = [await persistIntegrationProfile(), await persistIntegrationProfile(), await persistIntegrationProfile()];
            })();
        }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(

        /**
         * Drain every registered administration operation before closing the integration datasource.
         * Retain transaction cleanup and the original case outcome after failure or deadline.
         * No additional reset, cancellation or retry is introduced during teardown.
         */
        async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    /**
     * Keep ordinary command admission independent from unrelated canonical Access inspection.
     * Use a valid nonmember Group first and monitor the actual full-corpus reader without replacing its
     * result. Exercise each ordinary composition owner, then corrupt only that unused canonical record:
     * applicable compiled authority still admits commands while genuine Access refuses its full corpus.
     * Finally damage an applicable compiled frame and require refusal without a partial business write.
     */
    it.each(['packing', 'drivers'] as const)('separates %s ordinary authority from full Access validation', type =>
        withIntegrationDatabaseFixture(async () => {
            const [owner, manager] = actors;
            const root = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: owner.id}, title: 'Independent ordinary actions'});
            const resource: PermissionResourceReference = {resourceType: type, resourceId: root.id};
            const session = actor(manager);
            await grant(resource, manager, [reading, sharing,
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
                {capability: 'items.add', responsibility: 'use', value: 'allow'},
                {capability: 'items.remove', responsibility: 'use', value: 'allow'},
                {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
                {capability: 'connections.read', responsibility: 'use', value: 'allow'},
                {capability: 'connections.manage', responsibility: 'use', value: 'allow'}]);
            const group = await withLockedPermissionWrite(resource, [], transaction =>
                createPermissionGroup(transaction, resource, 'Unrelated nonmember Group'));
            const event = await getRootRepository(AppDataSource.manager, 'event').save({id: randomUUID(), owner: {id: manager.id},
                title: 'Actual destination', startDate: '2027-06-01', endDate: '2027-06-03'});
            const lockedAccess = vi.spyOn(entityAdminService, 'readCurrentPermissionAccess');
            const snapshotAccess = vi.spyOn(entityAdminService, 'readPermissionAccessOnManager');
            try {

                // Real metadata, item and self-assignment writers use no full canonical corpus under a valid unused Group.
                const metadata = await readPermissionListMetadata(type, root.id, session);
                expect((await savePermissionListMetadata(type, root.id, {title: 'Saved without unrelated inspection'}, metadata.editToken, session)).values.title)
                    .toBe('Saved without unrelated inspection');
                const item = await createPermissionListItem(type, root.id, {title: 'Actual item', description: null, maxAssignees: 5,
                    ...(type === 'packing' ? {requiredByAll: false} : {})}, session);
                expect((await setPermissionListSelfAssignment(type, root.id, item.id, true, session)).selfAssigned).toBe(true);
                expect((await setPermissionListSelfAssignment(type, root.id, item.id, false, session)).selfAssigned).toBe(false);
                expect(await deletePermissionListItem(type, root.id, item.id, session)).toEqual({changed: true});

                // Creation, listing, Copy, metadata editing and discontinuation retain their actual full-offer qualification.
                const input = {resource, session};
                const link = await createManagedPermissionLink({...input, pairs: [reading]});
                expect((await listManagedPermissionLinks(input)).links).toEqual([link]);
                expect(await copyManagedPermissionLink({...input, linkId: link.id})).toMatch(/^[0-9a-f]{64}$/);
                const edited = await editManagedPermissionLink({...input, linkId: link.id, editToken: link.editToken, remainingUses: 2});
                expect((await discontinueManagedPermissionLink({...input, linkId: link.id, editToken: edited.editToken})).revoked).toBe(true);

                // Standalone connection and optional-selection entries compose only actual held acceptance rows.
                const association = await readPermissionAssociation(resource, session);
                expect((await readPermissionInheritance(resource, session)).optionalPairs).toEqual([]);
                await changePermissionAssociation(resource,
                    {eventId: event.id, expectedEventId: null, editToken: association.editToken}, session);
                const inherited = await readPermissionInheritance(resource, session);
                expect(await replacePermissionInheritance(resource, {optionalPairs: [], editToken: inherited.editToken}, session)).toEqual({changed: false});
                expect(lockedAccess).not.toHaveBeenCalled();
                expect(snapshotAccess).not.toHaveBeenCalled();

                // A defensive corrupt-canonical witness cannot add an unrelated prerequisite to otherwise valid operations.
                await AppDataSource.getRepository(PermissionGroup).update(group.id, {policyData: {canonical: {version: 1,
                    cells: [['resource.read', 'use', 'allow'], ['resource.read', 'use', 'deny']]}}});
                expect((await readPermissionListMetadata(type, root.id, session)).values.title).toBe('Saved without unrelated inspection');
                expect(await copyManagedPermissionLink({...input, linkId: link.id})).toMatch(/^[0-9a-f]{64}$/);
                expect((await readPermissionAssociation(resource, session)).connection.event?.id).toBe(event.id);
                expect(lockedAccess).not.toHaveBeenCalled();
                expect(snapshotAccess).not.toHaveBeenCalled();
                await expect(readPermissionPolicyEdit(resource, {kind: 'audience', audience: 'profile'}, session)).rejects.toMatchObject({status: 503});
                expect(snapshotAccess).toHaveBeenCalledOnce();
                expect(lockedAccess).not.toHaveBeenCalled();

                // Applicable malformed compiled authority still refuses the whole ordinary write; no canonical fallback is installed.
                const baseline = await readPermissionListMetadata(type, root.id, session);
                await AppDataSource.getRepository(PermissionPersonalPolicy).update({...resource, profile: {id: manager.id}},
                    {policyData: {layout: 'unsupported-applicable-layout'}});
                await expect(savePermissionListMetadata(type, root.id, {title: 'Must not persist'}, baseline.editToken, session))
                    .rejects.toMatchObject({status: 503});
                expect((await getRootRepository(AppDataSource.manager, type).findOneByOrFail({id: root.id})).title).toBe('Saved without unrelated inspection');
            } finally {
                snapshotAccess.mockRestore();
                lockedAccess.mockRestore();
            }
        })());

    /**
     * Create a personal header with independent carried decisions and require full removal qualification.
     * Clear its cells incrementally while preserving the actual header identity, then distinguish an empty
     * header from a removed entry. A manager without underlying Use still cannot remove it; owner removal
     * deletes the policy alone and preserves the subject Profile.
     */
    it('retains personal identity, empty headers, omitted cells and atomic Add/Remove qualification', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, subject, resource} = await fixture();
        const target = {kind: 'personal' as const, profileId: subject.id};
        const first = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, entry: 'add', changes: [reading, {...description, responsibility: 'share', value: 'deny'}], editToken: first.editToken}]);

        // Keep the actual policy header identity separate from its cells and the still-existing subject Profile.
        const header = await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({...resource, profile: {id: subject.id}});
        await grant(resource, manager, [reading, sharing]);
        const partial = await readPermissionPolicyEdit(resource, target, actor(manager));

        // A positive basis alone cannot remove an unrelated Deny and widen the subject's authority.
        await expect(save(resource, manager, [{target, entry: 'remove', changes: [], editToken: partial.editToken}])).rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual(partial.cells);

        // Explicit Inherit removes cells without replacing the personal policy header or dropping omitted decisions.
        let baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [{...reading, value: 'inherit'}], editToken: baseline.editToken}]);
        baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        expect(baseline.cells).toEqual([{...description, responsibility: 'share', value: 'deny'}]);
        await save(resource, owner, [{target, changes: [{...description, responsibility: 'share', value: 'inherit'}], editToken: baseline.editToken}]);
        expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({...resource, profile: {id: subject.id}})).id).toBe(header.id);
        baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        expect(baseline.cells).toEqual([]);

        // A manager who loses ordinary Read cannot open the same policy or remove it using the prior token.
        await grant(resource, manager, [sharing, {...reading, value: 'inherit'}]);
        await expect(readPermissionPolicyEdit(resource, target, actor(manager))).rejects.toMatchObject({status: 403});
        await expect(save(resource, manager, [{target, entry: 'remove', changes: [], editToken: baseline.editToken}])).rejects.toMatchObject({status: 403});
        await save(resource, owner, [{target, entry: 'remove', changes: [], editToken: baseline.editToken}]);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneBy({...resource, profile: {id: subject.id}})).toBeNull();
        expect(await AppDataSource.getRepository(Profile).findOneBy({id: subject.id})).not.toBeNull();
    }));

    /**
     * Grant a manager only one Read/Share pair and submit a partly unauthorized audience patch.
     * Require complete rejection with unchanged saved cells, then attempt a self-grant followed by a dependent
     * write in the same command. Proposed cells cannot supply the authority missing from the command's
     * original current source, and the rejected Save must leave the audience empty.
     */
    it('rejects a partly authorized Save in full and never authorizes later cells from proposed grants', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, resource} = await fixture();
        await grant(resource, manager, [reading, sharing]);
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(manager));
        await expect(save(resource, manager, [{target, changes: [reading, description], editToken: baseline.editToken}]))
            .rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual([]);

        // A proposed self-grant is not current authority for another mutation in the same atomic Save.
        const self = {kind: 'personal' as const, profileId: manager.id};
        const ownBaseline = await readPermissionPolicyEdit(resource, self, actor(manager));
        await expect(save(resource, manager, [
            {target: self, changes: [{...description, responsibility: 'share'}], editToken: ownBaseline.editToken},
            {target, changes: [description], editToken: baseline.editToken},
        ])).rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual([]);
    }));

    /**
     * Grant resource Read plus independent Appoint, then permit an empty personal entry and empty Group creation.
     * That positive management basis must not manufacture Share for changing the Read cell.
     * Remove underlying Read and reject another Group creation, preserving independent responsibility
     * meaning and the actual positive-Use prerequisite.
     */
    it('permits an independent higher management basis without manufacturing Share or allowing missing Use', withIntegrationDatabaseFixture(async () => {
        const {manager, subject, resource} = await fixture();
        await grant(resource, manager, [reading, {...reading, responsibility: 'appoint'}]);
        const target = {kind: 'personal' as const, profileId: subject.id};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(manager));
        await save(resource, manager, [{target, entry: 'add', changes: [], editToken: baseline.editToken}]);

        // Independent Appoint can qualify empty-entry maintenance without becoming Share for the Read cell.
        const created = await savePermissionAdministration({resource, session: actor(manager), policies: [], groups: [
            {operation: 'create', name: 'Independent Appoint basis', members: [], changes: []},
        ]});
        expect(created.createdGroupIds).toHaveLength(1);
        const current = await readPermissionPolicyEdit(resource, target, actor(manager));
        await expect(save(resource, manager, [{target, changes: [reading], editToken: current.editToken}])).rejects.toMatchObject({status: 403});
        await grant(resource, manager, [{...reading, value: 'inherit'}]);
        await expect(savePermissionAdministration({resource, session: actor(manager), policies: [], groups: [
            {operation: 'create', name: 'No positive Use', members: [], changes: []},
        ]})).rejects.toMatchObject({status: 403});
    }));

    /**
     * Prepare two real Events, an attached Packing child and the exact mandatory connection uses/accepted Share basis.
     * A proposed local grant cannot retroactively authorize its own relink. After a separate committed grant,
     * a stale responsibility component must still roll back the combined association change and retain its
     * original Event and acceptance rows; no partial relink survives a rejected ordinary Save.
     */
    it('keeps association consent independent of the same Save and rolls back association consequences on stale local edits', withIntegrationDatabaseFixture(async () => {
        const {owner, manager} = await fixture();
        const events = [];
        for (let index = 0; index < 2; index++) events.push(await getRootRepository(AppDataSource.manager, 'event').save({
            id: randomUUID(), owner: {id: owner.id}, title: 'Consent Event', startDate: '2027-06-01', endDate: '2027-06-03',
        }));
        const child = await getRootRepository(AppDataSource.manager, 'packing').save({id: randomUUID(), owner: {id: owner.id},
            title: 'Independent consent', event: {id: events[0]!.id}});
        const resource: PermissionResourceReference = {resourceType: 'packing', resourceId: child.id};
        const first: PermissionResourceReference = {resourceType: 'event', resourceId: events[0]!.id};
        const second: PermissionResourceReference = {resourceType: 'event', resourceId: events[1]!.id};

        // Both mandatory connection Uses remain independently evaluated; accepted Share pairs do not supply local consent.
        const uses: readonly PermissionCell[] = [
            {capability: 'connections.read', responsibility: 'use', value: 'allow'},
            {capability: 'connections.manage', responsibility: 'use', value: 'allow'},
        ];
        const shares = uses.map(cell => ({...cell, responsibility: 'share' as const}));
        await grant(first, manager, [...uses, ...shares]);
        await grant(second, manager, uses);
        await grant(resource, manager, [reading, ...uses.map(cell => ({...cell, value: 'deny' as const}))]);
        await AppDataSource.getRepository(PermissionAcceptance).save(shares.map(pair => ({...resource, capability: pair.capability, responsibility: pair.responsibility})));
        const target = {kind: 'personal' as const, profileId: manager.id};
        let policy = await readPermissionPolicyEdit(resource, target, actor(manager));
        const association = await readPermissionAssociation(resource, actor(manager));

        // Submit the relink and local policy together so the actual command must reject self-authorizing consent atomically.
        const change = {eventId: second.resourceId, expectedEventId: first.resourceId, editToken: association.editToken};
        await expect(savePermissionAdministration({resource, session: actor(manager), groups: [], association: change,
            policies: [{target, changes: uses, editToken: policy.editToken}]})).rejects.toMatchObject({status: 403});
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(first.resourceId);
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells)
            .toEqual(expect.arrayContaining([reading, ...uses.map(cell => ({...cell, value: 'deny'}))]));

        // A separately committed grant supplies real independent consent. A later ordinary Save still must not
        // commit its association when another submitted component has a stale responsibility baseline.
        await save(resource, manager, [{target, changes: uses, editToken: policy.editToken}]);
        policy = await readPermissionPolicyEdit(resource, target, actor(manager));
        await grant(resource, manager, [description]);
        await expect(savePermissionAdministration({resource, session: actor(manager), groups: [], association: change,
            policies: [{target, changes: [{...uses[0]!, value: 'deny'}], editToken: policy.editToken}]})).rejects.toMatchObject({status: 412});
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(first.resourceId);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(2);
    }));

    /**
     * Save independent responsibility blocks from one baseline, then reject another change in the touched block.
     * Exercise explicit Inherit and a value changed then restored through actual writes.
     * A baseline matching the restored current block remains usable, without a revision counter or historical
     * change ledger substituting for the approved current-value comparison.
     */
    it('compares responsibility blocks, preserves independent edits and accepts change-then-restore current values', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const original = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [reading], editToken: original.editToken}]);
        const baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [sharing], editToken: baseline.editToken}]);
        await save(resource, owner, [{target, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken}]);

        // A second change inside the same responsibility block conflicts even when it names another capability.
        let current = await readPermissionPolicyEdit(resource, target, actor(owner));
        expect(current.cells).toContainEqual(sharing);
        await save(resource, owner, [{target, changes: [description], editToken: current.editToken}]);
        await expect(save(resource, owner, [{target, changes: [reading], editToken: current.editToken}])).rejects.toMatchObject({status: 412});
        current = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [{...description, value: 'inherit'}], editToken: current.editToken}]);
        current = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [reading], editToken: current.editToken}]);

        // Return Read to its former value before reusing that current-value baseline; no historical revision is compared.
        const before = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [{...reading, value: 'deny'}], editToken: before.editToken}]);
        current = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [reading], editToken: current.editToken}]);
        await save(resource, owner, [{target, changes: [description], editToken: before.editToken}]);
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toContainEqual(description);
    }));

    /**
     * Create a Group with an allowed resource decision and unrelated carried description Deny.
     * A partially qualified manager cannot read its maintenance baseline or remove that carried decision by
     * changing metadata/members. A separately permitted policy-only resource edit may still succeed while
     * leaving the real Group name, member set and unrelated decision intact.
     */
    it('checks every current and proposed Group decision for maintenance but keeps policy-only editing granular', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, subject, resource} = await fixture();
        await grant(resource, manager, [reading, sharing]);
        const created = await savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'create', name: 'Mixed responsibility', members: [subject.id], changes: [reading, {...description, value: 'deny'}]},
        ]});
        const id = created.createdGroupIds[0]!;
        const group = await readPermissionGroupEdit(resource, id, actor(owner));
        const missingMember = randomUUID();
        await expect(readPermissionGroupEdit(resource, id, actor(manager))).rejects.toMatchObject({status: 403});
        for (const member of [manager.id, missingMember]) {
            await expect(savePermissionAdministration({resource, session: actor(manager), policies: [], groups: [
                {operation: 'update', groupId: id, name: 'Escalated', members: [member],
                    changes: [{...description, value: 'inherit'}], editToken: group.editToken},
            ]})).rejects.toMatchObject({status: 403});
        }
        await expect(savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'update', groupId: id, members: [missingMember], editToken: group.editToken},
        ]})).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'missing-profile'});

        // Policy-only editing keeps its per-cell qualification without granting Group name/member maintenance.
        const policy = await readPermissionPolicyEdit(resource, {kind: 'group', groupId: id}, actor(manager));
        await save(resource, manager, [{target: policy.target, changes: [{...reading, value: 'deny'}], editToken: policy.editToken}]);
        const current = await readPermissionGroupEdit(resource, id, actor(owner));
        expect(current.name).toBe('Mixed responsibility');
        expect(current.memberProfileIds).toEqual([subject.id]);
        expect(current.decisions).toContainEqual({...description, value: 'deny'});
    }));

    /** Keep combined Group updates responsibility-scoped while deletion compares the complete current Group. */
    it('compares only touched policy responsibilities in a combined Group update', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, subject, resource} = await fixture();
        const session = actor(owner);
        const created = await savePermissionAdministration({resource, session, policies: [], groups: [
            {operation: 'create', name: 'Original group', members: [subject.id], changes: [reading]},
        ]});
        const groupId = created.createdGroupIds[0]!;
        const target = {kind: 'group' as const, groupId};
        const original = await readPermissionGroupEdit(resource, groupId, session);
        const originalPolicy = await readPermissionPolicyEdit(resource, target, session);

        // An intervening Share edit still invalidates whole deletion, but preserves an update restricted to Use.
        await save(resource, owner, [{target, editToken: originalPolicy.editToken, changes: [sharing]}]);
        await expect(savePermissionAdministration({resource, session, policies: [], groups: [
            {operation: 'delete', groupId, editToken: original.editToken},
        ]})).rejects.toMatchObject({status: 412});
        const denyRead = {...reading, value: 'deny'} as const;
        await savePermissionAdministration({resource, session, policies: [], groups: [
            {operation: 'update', groupId, name: 'Renamed group', members: [manager.id], editToken: original.editToken, changes: [denyRead]},
        ]});
        const afterUpdate = await readPermissionGroupEdit(resource, groupId, session);
        expect(afterUpdate).toMatchObject({name: 'Renamed group', memberProfileIds: [manager.id]});
        expect(afterUpdate.decisions).toEqual(expect.arrayContaining([denyRead, sharing]));

        // A different capability in the same Use block invalidates the next combined update atomically.
        const policy = await readPermissionPolicyEdit(resource, target, session);
        await save(resource, owner, [{target, editToken: policy.editToken, changes: [description]}]);
        await expect(savePermissionAdministration({resource, session, policies: [], groups: [
            {operation: 'update', groupId, name: 'Must not update', members: [], editToken: afterUpdate.editToken, changes: [reading]},
        ]})).rejects.toMatchObject({status: 412});
        const current = await readPermissionGroupEdit(resource, groupId, session);
        expect(current).toMatchObject({name: 'Renamed group', memberProfileIds: [manager.id]});
        expect(current.decisions).toEqual(expect.arrayContaining([denyRead, sharing, description]));
    }));

    /** Reject deletion if a restored roster matches the comparison but the held scope omitted its Profile. */
    it('refuses Group deletion when its matching roster contains an unplanned restored member', withIntegrationDatabaseFixture(async () => {
        const {owner, subject, resource} = await fixture();
        const session = actor(owner);
        const created = await savePermissionAdministration({resource, session, policies: [], groups: [
            {operation: 'create', name: 'Retained members', members: [subject.id], changes: []},
        ]});
        const groupId = created.createdGroupIds[0]!;
        const original = await readPermissionGroupEdit(resource, groupId, session);
        await savePermissionAdministration({resource, session, policies: [], groups: [
            {operation: 'update', groupId, members: [], editToken: original.editToken},
        ]});
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const policy = await readPermissionPolicyEdit(resource, target, session);

        // The command can read its Profile lock plan only after discovering the then-empty Group roster.
        const discovery = pauseAfterQuery((query, parameters) => isProfileReferenceDiscoveryQuery(query)
            && parameters?.includes(owner.id) === true);
        const pending = savePermissionAdministration({resource, session,
            policies: [{target, changes: [reading], editToken: policy.editToken}],
            groups: [{operation: 'delete', groupId, editToken: original.editToken}]});
        try {
            await requireQueryAttempt(discovery.reached, pending);
            await withLockedPermissionWrite(resource, [subject.id], manager => replacePermissionGroupMembers(manager, resource, groupId, [subject.id]));
            discovery.release();
            await expect(pending).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        } finally {
            discovery.release();
            await Promise.allSettled([pending]);
            discovery.stop();
        }

        // Restoring the input kept the original comparison valid. Neither component of the rejected Save persisted.
        expect(await readPermissionGroupEdit(resource, groupId, session)).toEqual(original);
        expect((await readPermissionPolicyEdit(resource, target, session)).cells).toEqual([]);
        await savePermissionAdministration({resource, session, policies: [], groups: [
            {operation: 'delete', groupId, editToken: original.editToken},
        ]});
        await expect(readPermissionGroupEdit(resource, groupId, session)).rejects.toMatchObject({status: 404});
    }));

    /**
     * Create a Group and independently extend its complete member set after capturing the original baseline.
     * Submit an audience write together with stale Group membership removal and require one atomic conflict.
     * Reload both sources: no preceding audience cell may persist and the whole newer member set must survive.
     */
    it('compares whole member sets and rolls back preceding policy writes on a stale Group component', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, subject, resource} = await fixture();
        const created = await savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'create', name: 'Membership', members: [subject.id], changes: []},
        ]});
        const id = created.createdGroupIds[0]!;
        const original = await readPermissionGroupEdit(resource, id, actor(owner));
        await savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'update', groupId: id, members: [subject.id, manager.id], editToken: original.editToken},
        ]});
        const target = {kind: 'audience' as const, audience: 'profile' as const};

        // The submitted audience change and stale whole-member-set edit share one transaction and must roll back together.
        const policy = await readPermissionPolicyEdit(resource, target, actor(owner));
        await expect(savePermissionAdministration({resource, session: actor(owner), policies: [
            {target, changes: [reading], editToken: policy.editToken},
        ], groups: [{operation: 'update', groupId: id, members: [], editToken: original.editToken}]})).rejects.toMatchObject({status: 412});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual([]);
        expect([...(await readPermissionGroupEdit(resource, id, actor(owner))).memberProfileIds].sort()).toEqual([subject.id, manager.id].sort());
    }));

    /**
     * Hold real identity/root source locks, start the ordinary Save and revoke its underlying Read before release.
     * The waiting command must re-evaluate current authority and reject rather than using its earlier baseline.
     * Inspect actual stored audiences afterward to require no surviving proposed policy row.
     */
    it('rechecks revoked authority after the actual command waits behind existing source locks', withIntegrationDatabaseFixture(async () => {
        const {manager, resource} = await fixture();
        await grant(resource, manager, [reading, sharing]);
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(manager));
        let pending: Promise<unknown> | undefined;
        try {
            await withLockedPermissionWrite(resource, [manager.id],

                /**
                 * Hold the admitted source writer while starting the actual competing administration Save.
                 * Retain that child promise, then revoke its underlying Read on this same writer manager before release.
                 * The surrounding case settles the command even if this writer fails and checks fresh rejection on success;
                 * this callback does not fabricate an authority result or cancel the separately started command.
                 */
                async transaction => {

                    // The command starts while this real source writer retains identity/root locks.
                    pending = save(resource, manager, [{target, changes: [reading], editToken: baseline.editToken}]).catch(error => error);
                    await writePermissionDecisions(transaction, resource, {kind: 'personal', profileId: manager.id}, [{...reading, value: 'deny'}]);
                });
        } finally {

            // The writer has released its locks on either outcome; retain the separately started Save through settlement.
            if (pending) await pending;
        }

        // After the competing source writer completes, await the command and inspect the actual unchanged audience storage.
        expect(await pending).toMatchObject({status: 403});
        const [stored] = await readPermissionAccess([resource], PERMISSION_MAX_COMPILED_BYTES);
        expect(stored!.audiences).toEqual([]);
    }));

    /**
     * Persist two distinct Guests and the first Guest's actual Profile with explicit Read/Share fixture decisions.
     * A matching Guest actor can save the audience cell; pairing that Profile with the other Guest must reject.
     * Reload through the legitimate actor to retain the previously saved value and prove no forged-control write.
     */
    it('admits a real Guest controller and rejects another Guest authentication before writing', withIntegrationDatabaseFixture(async () => {
        const {resource} = await fixture();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'P4 guest actor', token: randomUUID()});
        const other = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'Other guest actor', token: randomUUID()});
        const profile = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Guest manager', guest});
        await grant(resource, profile, [reading, sharing]);

        // Use the genuine Guest/Profile controller pair for the valid baseline before deliberately substituting another Guest.
        const session = {profile, auth: {guest}};
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const before = await readPermissionPolicyEdit(resource, target, session);
        await savePermissionAdministration({resource, session, groups: [], policies: [
            {target, changes: [reading], editToken: before.editToken},
        ]});
        const current = await readPermissionPolicyEdit(resource, target, session);
        expect(current.cells).toEqual([reading]);
        await expect(savePermissionAdministration({resource, session: {profile, auth: {guest: other}}, groups: [], policies: [
            {target, changes: [{...reading, value: 'deny'}], editToken: current.editToken},
        ]})).rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, session)).cells).toEqual([reading]);
    }));
});
