/**
 * Exercises prepared normalized permission inspection over real canonical/compiled storage and guarded snapshots.
 * Survey supplies a genuine resource outside the first operational hosts without activating normalized
 * Survey runtime authorization. Cases distinguish local administrator metadata from underlying Use and
 * Group-roster authority, preserve empty headers/zero totals, derive named recipients' account branches
 * and prevent arbitrary Profile lookup or stale management-cache reuse. Actual writer/lock owners prepare
 * each case; privacy assertions exclude hidden Group members, account/Guest secrets and private content.
 * These direct service/database tests do not expose a new route, UI or later permission phase. Guarded
 * setup and tracked drain hooks retain schema and transaction lifetime on failure.
 */

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {PermissionCell, PermissionHeaderTarget, PermissionRecipient, PermissionResourceReference} from '../../src/types/server/PermissionTypes';

import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {replacePermissionGroupMembers} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {
    inspectPermissionAccess, inspectPermissionGroupMembers, inspectPermissionRecipient,
} from '../../src/backend/modules/permissions/delivery/inspection';
import {checkPermissions} from '../../src/backend/modules/permissions/evaluation/evaluator';
import * as policies from '../../src/backend/modules/permissions/management/policies';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading = {capability: 'resource.read' as const, responsibility: 'use' as const};
const sharing = {...reading, responsibility: 'share' as const};
const description = {capability: 'description.read' as const, responsibility: 'use' as const};

/**
 * Persist a genuine Survey root with a fresh UUID, supplied owner and explicit private business text.
 * Return only its universal permission resource reference for the prepared inspection contract.
 * No Survey operation, inheritance relation or live normalized runtime reader is invented by this fixture.
 */
async function root(ownerId: string): Promise<PermissionResourceReference> {
    const resource = await getRootRepository(AppDataSource.manager, 'survey').save({id: randomUUID(), owner: {id: ownerId},
        title: 'Inspection fixture', description: 'Private business content'});
    return {resourceType: 'survey', resourceId: resource.id};
}

/**
 * Prepare supplied personal/audience policy changes through the established normalized writer and decision owner.
 * Declare the target Profile reference for personal rows and preserve the writer's actual lock/transaction scope.
 * No alternate canonical/compiled row shape or test-only evaluator is inserted; source admission and
 * compiled persistence failures propagate to the tracked case.
 */
async function write(resource: PermissionResourceReference, target: PermissionHeaderTarget, changes: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, target.kind === 'personal' ? [target.profileId] : [],

        /**
         * Apply the supplied fixture policy changes through the actual manager after declared root/target locks are acquired.
         * Return the canonical/compiled writer's real promise and retain its failures under the existing transaction owner.
         * These stored setup decisions are later inspected through production qualification; this callback neither
         * authorizes the viewer nor manufactures an inspection projection.
         */
        manager => policies.writePermissionDecisions(manager, resource, target, changes));
}

/**
 * Build a fresh prepared inspection recipient for the supplied admitted full-account Profile ID.
 * This supplies explicit account-kind/identity inputs without creating a saved Session or login.
 * Inspection remains responsible for current source authority and derives named subjects independently.
 */
function viewer(profileId: string): PermissionRecipient {
    return {accountKind: 'fullAccount', profileId};
}

/**
 * Register guarded normalized inspection scenarios for exact local policy headers, Group totals and named recipients.
 * Cases separate administration from underlying Use and roster disclosure, derive actual account/Guest branches
 * and reread stored authority after revocation rather than treating prior inspection as a reusable authorization.
 * The definition activates no production inspection route and leaves guarded schema and fixture lifetime to its hooks.
 */
describe('guarded permission inspection', () => {
    beforeAll(

        /**
         * Initialize the guarded disposable application schema through the tracked integration fixture wrapper.
         * Await its real setup promise under the unchanged hook budget before individual inspection cases write rows.
         * No policy, recipient or expected result is shared through this schema-only setup.
         */
        async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(

        /**
         * Drain every registered inspection/writer operation before closing the integration datasource.
         * Retain actual SQL completion, rollback and original case failures rather than abandoning live work
         * at a framework deadline. The hook starts no additional reset or permission activation.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();
            await closeIntegrationDatabase();
        });

    /**
     * Start with a local management grant and prepare named and empty Personal and Group policies.
     * Inspection must expose every authorized local header/decision and exact member total with limited attribution.
     * Hidden member identity and account/Guest secrets remain absent, and even an empty Group roster requires
     * its independent qualification; visible metadata is not general roster or private-content authority.
     */
    it('requires ordinary Read before showing full local policy and Group totals to a qualified manager', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const manager = await persistIntegrationProfile();
        const denied = await persistIntegrationProfile();
        const hiddenMember = await persistIntegrationProfile();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'Private guest',
            email: 'hidden-guest@example.test', token: randomUUID()});
        const guestProfile = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Empty guest header', guest});
        const resource = await root(owner.id);
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...sharing, value: 'allow'}]);
        await write(resource, {kind: 'personal', profileId: denied.id}, [{...description, value: 'deny'},
            {...description, responsibility: 'pass', value: 'deny'}]);
        await withLockedPermissionWrite(resource, [guestProfile.id, hiddenMember.id],

            /**
             * Create the empty Guest personal header and two distinct Groups on this admitted writer manager.
             * One Group carries the description denial and two declared direct members; the other stays empty.
             * Canonical/compiled writes reuse production owners in the same transaction so later inspection can
             * compare exact totals without inventing a second policy representation or disclosing a roster.
             */
            async writer => {

                // Retain the existing Guest identity even when its personal header contains no decisions.
                await policies.ensurePermissionPolicy(writer, resource, {kind: 'personal', profileId: guestProfile.id});

                // The populated and empty Groups independently exercise exact totals without exposing their rosters.
                const group = await policies.createPermissionGroup(writer, resource, 'Private direct roster');
                await policies.writePermissionGroupDecisions(writer, resource, group.id, [{...description, value: 'deny'}]);
                await replacePermissionGroupMembers(writer, resource, group.id, [guestProfile.id, hiddenMember.id]);
                await policies.createPermissionGroup(writer, resource, 'Empty group');
            });

        // A management grant alone cannot open Access. Read admits the existing bounded inspection.
        const request = {resource, recipient: viewer(manager.id)};
        await expect(inspectPermissionAccess(request)).rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...reading, value: 'allow'}]);
        const inspection = await inspectPermissionAccess(request);
        expect(inspection.effective.find(result => result.capability === reading.capability && result.responsibility === 'use'))
            .toMatchObject({effectiveValue: 'allow'});
        expect(new Set(inspection.personal.map(policy => policy.target.profileId))).toEqual(new Set([manager.id, denied.id, guestProfile.id]));
        expect(inspection.personal.find(policy => policy.target.profileId === guestProfile.id))
            .toEqual({target: {kind: 'personal', profileId: guestProfile.id}, name: guestProfile.name, decisions: []});
        expect(inspection.personal.find(policy => policy.target.profileId === denied.id)?.decisions)
            .toEqual([{...description, value: 'deny'}, {...description, responsibility: 'pass', value: 'deny'}]);
        expect(inspection.audiences).toHaveLength(5);
        expect(inspection.groups).toHaveLength(2);
        const populated = inspection.groups.find(group => group.name === 'Private direct roster')!;
        const empty = inspection.groups.find(group => group.name === 'Empty group')!;
        expect(populated).toMatchObject({memberCount: 2, decisions: [{...description, value: 'deny'}]});
        expect(empty).toMatchObject({memberCount: 0, decisions: []});
        expect(Object.keys(populated).sort()).toEqual(['decisions', 'id', 'memberCount', 'name']);

        // Check the entire serialized inspection boundary for actual hidden identity and credential values.
        const wire = JSON.stringify(inspection);
        for (const secret of [hiddenMember.id, guest.token, guest.email!, manager.user!.email]) expect(wire).not.toContain(secret);
        expect(inspection.effective.find(result => result.capability === sharing.capability && result.responsibility === 'share'))
            .toMatchObject({effectiveValue: 'allow', attribution: {status: 'visible', sources: [
                {origin: 'local', policy: {kind: 'personal', profileId: manager.id}},
            ]}});
        await expect(inspectPermissionGroupMembers(request, populated.id)).rejects.toMatchObject({status: 403});

        // Read plus Share on that same capability qualifies maintenance of the Group with no carried decisions.
        await expect(inspectPermissionGroupMembers(request, empty.id)).resolves.toEqual({groupId: empty.id, members: []});
    }));

    /**
     * Prepare a Group carrying a description decision and an administrator with only resource Read/Share.
     * Reject roster access until that carried description's Use and Share are both independently granted.
     * Accept equivalent Group UUID spelling, then remove underlying description Use and reject roster again,
     * while ordinary local inspection still reports the exact member count.
     */
    it('requires every carried Group decision for roster access and rechecks lost underlying Use', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const manager = await persistIntegrationProfile();
        const member = await persistIntegrationProfile();
        const resource = await root(owner.id);
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...reading, value: 'allow'}, {...sharing, value: 'allow'}]);
        const group = await withLockedPermissionWrite(resource, [member.id],

            /**
             * Create the selected Group, persist its carried description denial and attach the declared direct member.
             * Use the supplied held writer manager for every source write and return the actual saved Group identity.
             * The surrounding case then independently tests the viewer's complete roster qualification; preparation
             * adds no viewer grant or alternate inspection implementation.
             */
            async writer => {
                const created = await policies.createPermissionGroup(writer, resource, 'Qualified roster');

                // Both the carried decision and the direct member remain on this same admitted writer transaction.
                await policies.writePermissionGroupDecisions(writer, resource, created.id, [{...description, value: 'deny'}]);
                await replacePermissionGroupMembers(writer, resource, created.id, [member.id]);

                return created;
            });
        const request = {resource, recipient: viewer(manager.id)};
        await expect(inspectPermissionGroupMembers(request, group.id)).rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...description, value: 'allow'},
            {...description, responsibility: 'share', value: 'allow'}]);
        expect(await inspectPermissionGroupMembers(request, group.id.toUpperCase()))
            .toEqual({groupId: group.id, members: [{id: member.id, name: member.name}]});

        // An independent positive basis survives, but it cannot replace Use for the carried description decision.
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...description, value: 'inherit'}]);
        await expect(inspectPermissionGroupMembers(request, group.id)).rejects.toMatchObject({status: 403});
        expect((await inspectPermissionAccess(request)).groups[0]!.memberCount).toBe(1);
    }));

    /**
     * Prepare account and Guest personal headers under a Guest-audience Read policy.
     * Inspect each named subject as resource owner and require their distinct derived effective results with limited attribution.
     * The returned subject shape stays bounded; an unrelated valid Profile with no inspected header must
     * remain unavailable rather than enabling arbitrary identity lookup.
     */
    it('derives each named subject account branch and does not turn header inspection into arbitrary Profile lookup', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const account = await persistIntegrationProfile();
        const unknown = await persistIntegrationProfile();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'Guest subject', token: randomUUID()});
        const guestProfile = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Guest subject', guest});
        const resource = await root(owner.id);
        await write(resource, {kind: 'audience', audience: 'guest'}, [{...reading, value: 'allow'}]);
        await withLockedPermissionWrite(resource, [account.id, guestProfile.id],

            /**
             * Ensure empty personal headers for the existing account and Guest Profiles on this admitted writer.
             * Both declared Profile references share the supplied manager and retain their actual owner branches.
             * No decision is added to these headers: the following inspection must derive the distinct audience
             * result from real identity facts rather than from a fixture-supplied subject permission.
             */
            async writer => {
                await policies.ensurePermissionPolicy(writer, resource, {kind: 'personal', profileId: account.id});
                await policies.ensurePermissionPolicy(writer, resource, {kind: 'personal', profileId: guestProfile.id});
            });
        const request = {resource, recipient: viewer(owner.id)};

        // Each named header's actual User/Guest branch determines its own effective result, independent of the viewer.
        const accountResult = await inspectPermissionRecipient(request, account.id);
        const guestResult = await inspectPermissionRecipient(request, guestProfile.id.toUpperCase());
        expect(accountResult.effective.find(result => result.capability === reading.capability && result.responsibility === 'use')?.effectiveValue)
            .toBe('unavailable');
        expect(guestResult.effective.find(result => result.capability === reading.capability && result.responsibility === 'use')?.effectiveValue)
            .toBe('allow');
        expect(Object.keys(guestResult).sort()).toEqual(['controlled', 'effective', 'id', 'name']);
        expect(guestResult.effective.find(result => result.capability === reading.capability && result.responsibility === 'use'))
            .toMatchObject({attribution: {status: 'visible', sources: [{origin: 'local', policy: {kind: 'audience', audience: 'guest'}}]}});
        await expect(inspectPermissionRecipient(request, unknown.id)).rejects.toMatchObject({status: 404});
    }));

    /**
     * Give the resource broad ordinary Read while withholding management and reject both personal and anonymous inspection.
     * Grant Share, prime ordinary evaluation and perform authorized inspection through actual sources.
     * Remove that management decision and require a fresh inspection refusal despite the prior ordinary
     * cache/result, keeping management freshness distinct from ordinary read reuse.
     */
    it('rejects ordinary readers and anonymous viewers and does not borrow a cached management result after revocation', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const manager = await persistIntegrationProfile();
        const resource = await root(owner.id);
        await write(resource, {kind: 'audience', audience: 'everyone'}, [{...reading, value: 'allow'}]);
        const request = {resource, recipient: viewer(manager.id)};
        await expect(inspectPermissionAccess(request)).rejects.toMatchObject({status: 403});
        await expect(inspectPermissionAccess({resource, recipient: {accountKind: 'anonymous', profileId: null}}))
            .rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...sharing, value: 'allow'}]);
        expect(await checkPermissions({...request, context: 'ordinary', pairs: [sharing]})).toEqual({status: 'complete', allowed: true});
        await inspectPermissionAccess(request);
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...sharing, value: 'inherit'}]);
        await expect(inspectPermissionAccess(request)).rejects.toMatchObject({status: 403});
    }));
});
