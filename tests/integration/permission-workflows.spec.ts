/**
 * Exercises current Access reviews, saves and matching SQL on real persisted resources. The four adopted hosts
 * share Session and comparison admission. Survey is a storage witness and retains its own native workflow.
 */

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {randomUUID} from 'node:crypto';

import * as entityAdminController from '../../src/backend/controller/entity/access';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {withPermissionQuery} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {capturePermissionCommandAdmission} from '../../src/backend/modules/permissions/management/administration';
import {savePermissionAdministration} from '../../src/backend/modules/permissions/management/commands';
import type {NormalizedPermissionAccessSaveContract} from '../../src/types/shared/ApiSchemas';
import type {PermissionPair, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {ApiSessionAdmissionEvidence} from '../../src/types/server/ApiServerTypes';
import type {TestIdentifierRow} from '../../src/types/tests/TestTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';

import * as surveyService from '../../src/backend/modules/database/services/SurveyService';

import {
    createActivityPlanWithSlot, createDriversListWithItem, createIntegrationEvent, createPackingListWithItem,
    persistIntegrationPermissionSession, prepareIntegrationProfileFixture,
} from '../keywords/coreDomainKeywords';
import {grantOverviewPersonalRead, readOverviewForProfile} from '../keywords/overviewKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;

const eventRead = {capability: 'resource.read', responsibility: 'use'} as const;
const eventConfigure = {capability: 'event.configure', responsibility: 'use'} as const;

/** Acknowledge the actual review of the submitted policy on the same controlled owner Session. */
async function saveReviewedAccess(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    policies: NormalizedPermissionAccessSaveContract['policies']): Promise<void> {
    const draft = {policies, groups: []};
    const {reviewToken, prospectiveGroupIds} = await entityAdminController.reviewPreparedEntityAccessMaintenance(resource, admission, draft);
    await entityAdminController.savePreparedEntityAccessMaintenance(resource, admission, draft, {reviewToken, prospectiveGroupIds});
}

/** Check the exact pair selection on the real delegate and bounded Event set using the shared authorized relation. */
async function matchingEvents(resourceIds: readonly string[], requiredPairs: readonly PermissionPair[]): Promise<string[]> {
    const recipient = {accountKind: 'fullAccount', profileId: participant.id} as const;
    const result = await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs},
        scope => scope.where('authorizedRoot.id IN (:...resourceIds)', {resourceIds}),
        query => query.select('authorizedRoot.id', 'id').orderBy('authorizedRoot.id').getRawMany<TestIdentifierRow>());
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') throw new Error('Expected a complete Event permission relation');
    return result.value.map(row => row.id);
}

beforeAll(

    /**
     * Prepare the shared guarded schema and persist three independent account/Profile actors for this file.
     * The common keyword owns tracked database setup; later cases allocate their own roots and grant rows.
     * No expected permission projection or mutable Session is shared, and setup failures keep their real outcome.
     */
    async function prepareWorkflowActors() {
        ({owner, participant} = await prepareIntegrationProfileFixture());
    });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

afterAll(

    /**
     * Drain every registered permission scenario before closing the integration datasource.
     * Retain actual SQL completion and original case failures rather than cancelling work at a deadline.
     * This hook starts no new schema reset, permission write or automatic repair attempt.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

describe('permission user stories', () => {
    it.each(['packing', 'drivers', 'event', 'activity'] as const)(
        '%s refuses absent Profiles and requires current policy comparison evidence', withIntegrationDatabaseFixture(async resourceType => {
            let resourceId: string;
            if (resourceType === 'packing') [resourceId] = await createPackingListWithItem(owner.id);
            else if (resourceType === 'drivers') [resourceId] = await createDriversListWithItem(owner.id);
            else if (resourceType === 'activity') resourceId = await createActivityPlanWithSlot(owner.id);
            else resourceId = await createIntegrationEvent(owner.id, 'Access admission order');
            const resource = {resourceType, resourceId};
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const current = {kind: 'personal', profileId: participant.id} as const;
            const missing = {kind: 'personal', profileId: randomUUID()} as const;
            const currentBaseline = await entityAdminController.readPreparedPermissionPolicy(resource, admission, current);
            const absentBaseline = await entityAdminController.readPreparedPermissionPolicy(resource, admission, missing);
            expect(currentBaseline).toMatchObject({exists: false, cells: []});
            expect(absentBaseline).toMatchObject({exists: false, cells: []});

            // A baseline can describe an absent header. A missing real Profile cannot be a target of Save.
            await expect(entityAdminController.reviewPreparedEntityAccessMaintenance(resource, admission, {groups: [],
                policies: [{profileId: missing.profileId, entry: 'add', changes: [], editToken: absentBaseline.editToken}]}))
                .rejects.toMatchObject({status: 404, code: 'NOT_FOUND'});

            // Check the guarded writer with a missing token, then use genuinely issued but wrong-subject evidence in Review.
            await expect(savePermissionAdministration({resource, ...capturePermissionCommandAdmission(admission), groups: [],
                policies: [{target: current, entry: 'add', changes: [], editToken: undefined}]})).rejects.toMatchObject({status: 428});
            await expect(entityAdminController.reviewPreparedEntityAccessMaintenance(resource, admission, {groups: [],
                policies: [{profileId: participant.id, entry: 'add', changes: [], editToken: absentBaseline.editToken}]}))
                .rejects.toMatchObject({status: 412});
            expect(await entityAdminController.readPreparedPermissionPolicy(resource, admission, current)).toEqual(currentBaseline);
            expect(await entityAdminController.readPreparedPermissionPolicy(resource, admission, missing)).toEqual(absentBaseline);
        }),
    );

    it('delegates, lists, updates and revokes Event access while accepting an unchanged policy', withIntegrationDatabaseFixture(async () => {
        const resourceId = await createIntegrationEvent(owner.id, 'Permission workflow event');
        const resource = {resourceType: 'event', resourceId} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const target = {kind: 'personal', profileId: participant.id} as const;
        const read = {...eventRead, value: 'allow'} as const;
        const configure = {...eventConfigure, value: 'allow'} as const;
        const configurationMatches = () => matchingEvents([resourceId], [eventRead, eventConfigure]);

        const absent = await entityAdminController.readPreparedPermissionPolicy(resource, admission, target);
        expect(absent.exists).toBe(false);
        await saveReviewedAccess(resource, admission, [{profileId: participant.id, entry: 'add', changes: [read], editToken: absent.editToken}]);
        const granted = await entityAdminController.readPreparedPermissionPolicy(resource, admission, target);
        expect(granted).toMatchObject({exists: true, cells: [read]});
        expect((await entityAdminController.readPreparedEntityAccess(resource, admission)).policies)
            .toContainEqual(expect.objectContaining({baseline: expect.objectContaining({target, exists: true})}));
        await saveReviewedAccess(resource, admission, [{target, changes: [read], editToken: granted.editToken}]);
        expect(await entityAdminController.readPreparedPermissionPolicy(resource, admission, target)).toEqual(granted);
        expect(await configurationMatches()).toEqual([]);

        // Configure and Read remain independent. A retained Configure cell does not substitute for Read.
        await saveReviewedAccess(resource, admission, [{target, changes: [configure], editToken: granted.editToken}]);
        const upgraded = await entityAdminController.readPreparedPermissionPolicy(resource, admission, target);
        expect(upgraded.cells).toEqual(expect.arrayContaining([read, configure]));
        expect(await configurationMatches()).toEqual([resourceId]);
        await saveReviewedAccess(resource, admission, [{target, changes: [{...read, value: 'inherit'}], editToken: upgraded.editToken}]);
        const retained = await entityAdminController.readPreparedPermissionPolicy(resource, admission, target);
        expect(retained.cells).toEqual([configure]);
        expect(await configurationMatches()).toEqual([]);
        await saveReviewedAccess(resource, admission, [{profileId: participant.id, entry: 'remove', changes: [], editToken: retained.editToken}]);
        expect((await entityAdminController.readPreparedPermissionPolicy(resource, admission, target)).exists).toBe(false);
        expect(await configurationMatches()).toEqual([]);
    }));

    /** A saved Personal policy grants on its exact Event and leaves a second Event under the same owner private. */
    it('keeps permissions isolated between entities', withIntegrationDatabaseFixture(async () => {
        const first = await createIntegrationEvent(owner.id, 'Permission workflow Event');
        const second = await createIntegrationEvent(owner.id, 'Independent Event under the same owner');
        await grantOverviewPersonalRead({type: 'event', id: first}, participant);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const target = {kind: 'personal', profileId: participant.id} as const;
        expect(await entityAdminController.readPreparedPermissionPolicy({resourceType: 'event', resourceId: first}, admission, target))
            .toMatchObject({exists: true, cells: [{...eventRead, value: 'allow'}]});
        expect(await entityAdminController.readPreparedPermissionPolicy({resourceType: 'event', resourceId: second}, admission, target))
            .toMatchObject({exists: false, cells: []});
        expect(await matchingEvents([first, second], [eventRead])).toEqual([first]);
    }));

    it('persists all audiences through unchanged Save, sparse update and explicit Inherit', withIntegrationDatabaseFixture(async () => {
        const resourceId = await createIntegrationEvent(owner.id, 'Audience permission lifecycle');
        const resource = {resourceType: 'event', resourceId} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const allowRead = {...eventRead, value: 'allow'} as const;
        const denyRead = {...eventRead, value: 'deny'} as const;
        const denyConfigure = {...eventConfigure, value: 'deny'} as const;
        const allowConfigure = {...eventConfigure, value: 'allow'} as const;
        const selections = [
            {audience: 'everyone', changes: [allowRead, denyConfigure]},
            {audience: 'profile', changes: [allowRead]},
            {audience: 'guest', changes: [denyRead]},
            {audience: 'fullAccount', changes: [denyConfigure]},
            {audience: 'participant', changes: [allowRead, allowConfigure]},
        ] as const;
        const targets = selections.map(({audience}) => ({kind: 'audience' as const, audience}));

        /** Read each actual baseline before binding the next Save to those full current comparison values. */
        function readAudiences() {
            return Promise.all(targets.map(target => entityAdminController.readPreparedPermissionPolicy(resource, admission, target)));
        }

        const empty = await readAudiences();
        const pending = targets.map((target, index) => ({target, changes: [...selections[index]!.changes], editToken: empty[index]!.editToken}));
        await saveReviewedAccess(resource, admission, pending);
        const original = await readAudiences();
        expect(original.map(value => value.cells)).toEqual(selections.map(selection => selection.changes));
        await saveReviewedAccess(resource, admission, pending.map((policy, index) => ({...policy, editToken: original[index]!.editToken})));
        expect(await readAudiences()).toEqual(original);

        // Change one cell in one audience. The sibling Configure cell and every omitted audience stay intact.
        const [everyone] = targets;
        await saveReviewedAccess(resource, admission, [{target: everyone!, changes: [denyRead], editToken: original[0]!.editToken}]);
        const edited = await readAudiences();
        expect(edited[0]!.cells).toEqual([denyRead, denyConfigure]);
        expect(edited.slice(1)).toEqual(original.slice(1));
        await saveReviewedAccess(resource, admission, [{target: everyone!, changes: [{...allowRead, value: 'inherit'}], editToken: edited[0]!.editToken}]);
        const inherited = await readAudiences();
        expect(inherited[0]!.cells).toEqual([denyConfigure]);
        expect(inherited.slice(1)).toEqual(original.slice(1));
    }));

    it('finds only Events matching the requested permission pairs', withIntegrationDatabaseFixture(async () => {
        const readable = await createIntegrationEvent(owner.id, 'Readable Event');
        const privateEvent = await createIntegrationEvent(owner.id, 'Independent private Event');
        await grantOverviewPersonalRead({type: 'event', id: readable}, participant);

        expect(await matchingEvents([readable, privateEvent], [eventRead])).toEqual([readable]);
        expect(await matchingEvents([readable, privateEvent], [eventRead, eventConfigure])).toEqual([]);
    }));

    /** Check the real management Overview for the owner and for a delegate with a local readable Personal policy. */
    it('includes owned and delegated activity plans in management', withIntegrationDatabaseFixture(async () => {

        const planId = await activityService.createActivityPlanTx(owner.id, 'Delegated activity', 'Shared', '2027-06-01', '2027-06-03', []);
        await grantOverviewPersonalRead({type: 'activity', id: planId}, participant);
        const query = {collection: 'owner', region: 'main', type: 'activity', q: 'Delegated activity'} as const;
        const managed = await readOverviewForProfile(query, participant);
        expect(managed.items.map(plan => plan.id)).toContain(planId);
        expect(managed.items.find(plan => plan.id === planId)?.capabilities?.remove ?? false).toBe(false);
        const owned = await readOverviewForProfile(query, owner);
        expect(owned.items.find(plan => plan.id === planId)?.capabilities?.remove).toBe(true);
    }));

    /** Persist and reload independent audience values for Survey as a storage witness. */
    it('persists audience permissions under a survey resource type', withIntegrationDatabaseFixture(async () => {
        const resourceId = await surveyService.createSurveyTx(owner.id, 'Shared survey', 'Visibility', [
            {weekday: 'WED', week: '3'},
        ]);
        const resource = {resourceType: 'survey', resourceId} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const fullAccount = {kind: 'audience', audience: 'fullAccount'} as const;
        const allow = {...eventRead, value: 'allow'} as const;
        const deny = {...eventRead, value: 'deny'} as const;
        await adminService.withLockedPermissionWrite(resource, [], async manager => {
            await writePermissionDecisions(manager, resource, everyone, [allow]);
            await writePermissionDecisions(manager, resource, fullAccount, [deny]);
        });
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        expect((await entityAdminController.readPreparedPermissionPolicy(resource, admission, everyone)).cells).toEqual([allow]);
        expect((await entityAdminController.readPreparedPermissionPolicy(resource, admission, fullAccount)).cells).toEqual([deny]);
    }));

});
