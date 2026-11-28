
/**
 * Exercises versioned Survey operations with actual account/Guest Profiles, recurring choices and persisted ballots.
 * Direct controller calls protect standalone creation, collaborative choice/vote admission, ballot
 * replacement, generated response shape/privacy, owner-only settings/lifecycle and real Overview cards.
 * Survey results intentionally disclose participating Profile identities/names while excluding account
 * and Guest credentials. The guarded schema/actor fixture and tracked case/drain lifecycle retain real
 * ORM constraints/cascades. These are direct operation tests, not HTTP/browser journeys; sequential
 * ballot replacement is not claimed as atomic concurrent replacement, and Survey gains no general mask/admin model.
 */

import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import type {SurveyCreateInputContract} from '../../src/types/shared/ApiSchemas';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import * as surveys from '../../src/backend/controller/surveyController';
import {surveyFlow} from '../../src/backend/routes/surveyFlow';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {getArchiveStates} from '../../src/backend/modules/archive/lifecycle';
import {archiveKey} from '../../src/backend/modules/archive/policy';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
import {SurveyCombination} from '../../src/backend/modules/database/entities/surveys/SurveyCombination';
import {SurveyResponse} from '../../src/backend/modules/database/entities/surveys/SurveyResponse';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {readOverviewForProfile, saveOverviewVisibilityForProfile} from '../keywords/overviewKeywords';
import {getVisibilityPreferences} from '../../src/backend/modules/database/services/overview/OverviewService';
import type {SessionLike} from '../../src/types/server/PermissionTypes';

import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;
let guest: Profile;

/**
 * Project the supplied persisted Profile into the SessionLike account branch used by Survey operations.
 * Use its Guest relation when present, otherwise its existing User relation, retaining the exact Profile.
 * This constructs no Session store, authentication exchange or cookie; actual account/owner admission
 * stays with the invoked production operation and is not inferred from a fixture cast.
 */
function actor(profile: Profile): SessionLike {
    return {profile, auth: profile.guest ? {guest: profile.guest} : {user: profile.user!}};
}

/**
 * Build a fresh generated Survey creation input with a fixed title, description and two recurring choices.
 * Keep Monday/first and Friday/last as explicit independent fixture values rather than deriving them
 * from the read projection. This helper persists nothing and supplies no sharing masks, Event relation
 * or ownership decision; the real creation operation owns those feature constraints.
 */
function creation(): SurveyCreateInputContract {
    return {title: 'Monthly gathering', description: 'Choose the recurring day', combinations: [
            {weekday: 'MON', nthWeek: '1'}, {weekday: 'FRI', nthWeek: 'LAST'},
        ]};
}

/**
 * Create a real standalone Survey for the prepared account owner and return its saved ID.
 * Use the generated input factory and actual versioned feature creator without an uploaded image.
 * No repository, transaction or authorization implementation is substituted; production validation/
 * persistence failures propagate and each caller retains its own Survey/ballot scope.
 */
async function fixture(): Promise<string> {
    return (await surveys.createSurvey(creation(), undefined, actor(owner))).id;
}

/**
 * Initialize the guarded schema and persist the account owner, account voter and separate Guest/Profile voter.
 * Use real ORM entities, a fresh Guest token and production-shaped account factory records; no
 * Survey, ballot or response cache is precomputed. The enclosing tracked hook owns completion and
 * teardown, with native setup failures preserved rather than replaced by synthetic identity evidence.
 */
async function prepareNativeIntegrationFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile({name: 'Survey owner'});
    participant = await persistIntegrationProfile({name: 'Account participant'});

    // A real registered Guest/Profile is a distinct collaboration actor, with credentials excluded from result projection.
    const identity = await AppDataSource.getRepository(Guest).save({id: generateUniqueId(), username: 'Registered guest', token: randomUUID()});
    guest = await AppDataSource.getRepository(Profile).save({id: generateUniqueId(), name: 'Guest participant', guest: identity});
}
beforeAll(

    /**
     * Invoke the named schema/account/Guest preparation through the existing tracked integration fixture owner.
     * Await its original promise under the unchanged hook budget so setup remains observable to drain
     * hooks. This creates the shared actor basis only, without making a request, rendering a Survey or
     * priming a case's membership/result projection.
     */
    async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); }, 120_000);
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
afterAll(

    /**
     * Drain every tracked Survey case/setup operation before closing this file's integration datasource.
     * Real SQL settlement remains awaited on success and failure; no operation is cancelled, retried or
     * reported passed by teardown. The hook adds no schema reset or filesystem sweep and retains the
     * next suite's independent responsibility to prepare its guarded fixture.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register versioned Survey operations against real standalone Survey, choice, account and Guest persistence.
 * Cases preserve native recurring choices and ballot replacement while challenging foreign choices, private
 * result fields, account-only creation, owner-only management and current Overview/lifecycle projections.
 * Each case retains its own rows and assertions under guarded hooks; this definition installs no HTTP middleware or normalized cutover.
 */
describe('versioned Survey production operations', () => {

    /**
     * Reject unauthenticated creation without increasing the actual Survey count, then create the admitted owner's root.
     * Compare saved ownership, exact recurring choices and generated view capabilities/empty ballots.
     * Event linkage, general permission/default masks and administrator fields must remain outside this standalone feature projection.
     */
    it('creates a standalone survey with recurring choices and no general sharing setup', withIntegrationDatabaseFixture(async () => {
        const before = await AppDataSource.getRepository(Survey).count();
        await expect(surveys.createSurvey(creation(), undefined, {})).rejects.toMatchObject({status: 401});
        expect(await AppDataSource.getRepository(Survey).count()).toBe(before);

        const id = await fixture();
        const persisted = await surveyService.getSurveyById(id);
        expect(persisted).toMatchObject({title: creation().title, ownerId: owner.id});
        expect(persisted).not.toHaveProperty('eventId');
        const view = (await surveys.readSurvey(id, actor(owner))).data;
        expect(view.combinations).toMatchObject(creation().combinations);
        expect(view).toMatchObject({entityType: 'survey', ownAnswers: {}, responses: [],
            capabilities: {manageSettings: true, addCombination: true, submitBallot: true}});
        expect(contractValidator('SurveyView')(view)).toBe(true);
        for (const excluded of ['eventId', 'currentEventId', 'defaultPermissions', 'permissions', 'admins']) {
            expect(view).not.toHaveProperty(excluded);
        }
    }));

    /**
     * Compare account and registered Guest collaboration on one persisted Survey while rejecting an anonymous read.
     * Both admitted actors can add recurring choices and vote but cannot read owner settings.
     * The actual choice/result reads distinguish collaboration from owner management without introducing a general sharing mask.
     */
    it('admits account and registered guest combinations without owner management authority', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        await expect(surveys.readSurvey(id, {})).rejects.toMatchObject({status: 401});
        for (const [index, profile] of [participant, guest].entries()) {
            expect((await surveys.readSurvey(id, actor(profile))).data.capabilities).toEqual({
                manageSettings: false, addCombination: true, submitBallot: true,
            });
            await surveys.addSurveyCombination(id, {weekday: index === 0 ? 'WED' : 'SUN', nthWeek: '3'}, actor(profile));
            await expect(surveys.readSurveySettings(id, actor(profile))).rejects.toMatchObject({status: 403});
        }
        expect(await surveyService.getCombinationsBySurveyId(id)).toHaveLength(4);
        expect(await surveyService.getResponsesSorted(id)).toEqual({});
    }));

    /**
     * Save one valid ballot, then submit a choice belonging to another real Survey.
     * Require semantic rejection before the original ballot is replaced and verify the foreign Survey remains unanswered.
     * Independent current reads protect parent scoping and retained persistence, beyond a rejected promise alone.
     */
    it('rejects a foreign choice before replacing an existing ballot', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const foreignId = await fixture();
        const own = (await surveys.readSurvey(id, actor(participant))).data.combinations[0]!;
        const foreign = (await surveys.readSurvey(foreignId, actor(participant))).data.combinations[0]!;
        await surveys.submitSurveyBallot(id, {answers: {[own.id]: 'yes'}}, actor(participant));
        await expect(surveys.submitSurveyBallot(id, {answers: {[foreign.id]: 'maybe'}}, actor(participant)))
            .rejects.toMatchObject({status: 400});
        expect((await surveys.readSurvey(id, actor(participant))).data.ownAnswers).toEqual({[own.id]: 'yes'});
        expect(await surveyService.getResponsesSorted(foreignId)).toEqual({});
    }));

    /**
     * Add a recurring choice as one actor and repeat it from a second actor's potentially stale view.
     * Exercise the real uniqueness boundary and require the declared conflict identity/status.
     * Reload all choices to retain the previous collection plus exactly one matching recurrence rather than mocking a duplicate detector.
     */
    it('identifies an already saved recurring choice as a known rejection while preserving every saved choice', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const combination = {weekday: 'WED', nthWeek: '3'} as const;
        await surveys.addSurveyCombination(id, combination, actor(participant));

        // The second actor can submit a stale view. Exercise the actual database
        // uniqueness rejection rather than replacing the persistence owner.
        await expect(surveys.addSurveyCombination(id, combination, actor(guest)))
            .rejects.toMatchObject({code: 'SURVEY_COMBINATION_EXISTS', status: 409});
        const saved = await surveyService.getCombinationsBySurveyId(id);
        expect(saved).toHaveLength(3);
        expect(saved.filter(item => item.weekday === 'WED' && item.nthWeek === '3')).toHaveLength(1);
    }));

    /**
     * Replace one Profile's actual ballot while retaining another Profile's independent answers and named results.
     * Empty answers clear only the current ballot; the native scoped deletion owner is then exercised against a newly saved response.
     * These sequential persistence witnesses protect omission/isolation and do not claim atomic concurrent replacement or a revision protocol.
     */
    it('replaces omitted answers, preserves the other profile and clears an empty ballot', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const [first, second] = (await surveys.readSurvey(id, actor(participant))).data.combinations;
        await surveys.submitSurveyBallot(id, {answers: {[first!.id]: 'yes', [second!.id]: 'maybe'}}, actor(participant));
        await surveys.submitSurveyBallot(id, {answers: {[first!.id]: 'no'}}, actor(guest));

        // This intentionally exercises the unchanged sequential replacement.
        // It establishes omission/isolation, not atomic concurrent replacement.
        await surveys.submitSurveyBallot(id, {answers: {[second!.id]: 'yes'}}, actor(participant));
        const replaced = (await surveys.readSurvey(id, actor(participant))).data;
        expect(replaced.ownAnswers).toEqual({[second!.id]: 'yes'});
        expect(replaced.responses).toEqual(expect.arrayContaining([
            {profileId: participant.id, name: participant.name, answers: {[second!.id]: 'yes'}},
            {profileId: guest.id, name: guest.name, answers: {[first!.id]: 'no'}},
        ]));
        expect((await surveys.readSurvey(id, actor(guest))).data.ownAnswers).toEqual({[first!.id]: 'no'});
        await surveys.submitSurveyBallot(id, {answers: {}}, actor(participant));
        expect((await surveys.readSurvey(id, actor(participant))).data).toMatchObject({ownAnswers: {}, responses: [
                {profileId: guest.id, name: guest.name, answers: {[first!.id]: 'no'}},
            ]});

        // The native scoped deletion owner remains adopted after retiring its
        // weaker standalone ballot fixture. Removing this Profile cannot erase
        // another participant's saved answers.
        await surveys.submitSurveyBallot(id, {answers: {[first!.id]: 'yes'}}, actor(participant));
        await surveyService.deleteResponsesByProfileId(participant.id, id);
        expect((await surveys.readSurvey(id, actor(participant))).data).toMatchObject({ownAnswers: {}, responses: [
                {profileId: guest.id, name: guest.name, answers: {[first!.id]: 'no'}},
            ]});
    }));

    /**
     * Save a Guest's real answer and compare the versioned named response with native database result values.
     * Validate the generated Survey view while retaining the reader's empty own-answer projection.
     * Profile identity/name disclosure is intentional here; owner/account links, credentials and the actual Guest token must remain absent.
     */
    it('projects named native results while excluding unrelated account and guest secrets', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const choice = (await surveys.readSurvey(id, actor(guest))).data.combinations[0]!;
        await surveys.submitSurveyBallot(id, {answers: {[choice.id]: 'maybe'}}, actor(guest));
        const view = (await surveys.readSurvey(id, actor(participant))).data;
        const native = await surveyService.getResponsesSorted(id);
        expect(view.responses).toEqual([{profileId: guest.id, name: native[guest.id]![0]!.name,
            answers: {[choice.id]: native[guest.id]![0]!.answer}}]);
        expect(view.ownAnswers).toEqual({});
        expect(contractValidator('SurveyView')(view)).toBe(true);
        const wire = JSON.stringify(view);
        for (const hidden of ['ownerId', 'userId', 'guestId', 'email', 'password', 'migrationToken', guest.guest!.token]) {
            expect(wire).not.toContain(hidden);
        }
    }));

    /**
     * Move stored Survey ownership to the real Guest Profile and read its admitted duplicate draft.
     * Compare the owner Settings controls before and after the transfer and refuse the previous owner.
     * Require the create-entry journey to redirect and direct creation to reject that Guest despite ownership.
     * This distinguishes retained owner preview authority from the separate full-account creation policy without inventing a new owner kind.
     */
    it('admits an owning guest duplicate draft while keeping its eventual creation account-only', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const settings = await surveys.readSurveySettings(id, actor(owner));
        expect(settings.capabilities).toMatchObject({editHeader: true, duplicate: true, managePermissions: false});
        expect(settings.capabilities.duplicateRequiresAccount).toBeUndefined();

        // Ownership can outlive account membership. Exercise this real stored
        // relationship rather than equating every owner with a full account.
        await AppDataSource.getRepository(Survey).update(id, {owner: {id: guest.id}});
        await expect(surveys.readSurveySettings(id, actor(owner))).rejects.toMatchObject({status: 403});
        expect((await surveys.readSurveySettings(id, actor(guest))).capabilities).toMatchObject({
            editHeader: true, duplicate: false, duplicateRequiresAccount: true, managePermissions: false,
        });
        expect(await surveys.readSurveyDuplicate(id, actor(guest))).toMatchObject({
            title: creation().title, combinations: creation().combinations,
        });
        expect((await surveyFlow.readCreateEntry(actor(guest), `/survey/${id}/duplicate`)).entry)
            .toMatchObject({kind: 'redirect'});
        await expect(surveys.createSurvey(creation(), undefined, actor(guest))).rejects.toMatchObject({status: 403});
    }));

    /**
     * Persist a uniquely searchable Survey, image reference and a Guest No ballot before reading real owner/participant Overview regions.
     * Compare standalone card identity, image route and independently allowed lifecycle actions with generated validation.
     * Archive the root and require its moved owner card while preserving the Guest ballot; No remains participation without ownership or an Event parent.
     */
    it('projects owned and participating Surveys through the real Overview with migrated standalone actions and images', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const title = `Overview survey ${id}`;
        await surveys.patchSurveyMetadata(id, {title}, actor(owner));
        await updateRootHeader('survey', id, 'uploads/overview-survey.png');
        const choice = (await surveys.readSurvey(id, actor(guest))).data.combinations[0]!;
        await surveys.submitSurveyBallot(id, {answers: {[choice.id]: 'no'}}, actor(guest));

        // Read actual ORM discovery, membership and card projection together.
        // A No answer is participation; it grants neither ownership nor a parent.
        const owned = await readOverviewForProfile({collection: 'owner', region: 'main', type: 'survey', q: title}, owner);
        const participating = await readOverviewForProfile({collection: 'participant', region: 'main', type: 'survey', q: title}, guest);
        expect(owned.items).toHaveLength(1);
        expect(participating.items).toHaveLength(1);
        expect(owned).toMatchObject({parent: null, eventId: null, totalChildren: 0});
        expect(participating).toMatchObject({parent: null, eventId: null, totalChildren: 0});
        const card = {id, type: 'survey', title, url: `/survey/${id}`,
            headerUrl: `/api/v1/surveys/${id}/header`, eventContext: null, children: null,
            archived: false, inheritedArchived: false};
        expect(owned.items[0]).toMatchObject({...card,
            capabilities: {archive: true, restore: false, duplicate: true, remove: true}});
        expect(participating.items[0]).toMatchObject(card);
        expect(participating.items[0].capabilities).toBeUndefined();
        expect(contractValidator('OverviewRegion')(owned)).toBe(true);
        expect(contractValidator('OverviewRegion')(participating)).toBe(true);

        // Only the actual owner or a responder can change their own placement. The saved ballot is sufficient for the Guest.
        const reference = {type: 'survey', id} as const;
        await expect(saveOverviewVisibilityForProfile(reference, 'hidden', participant))
            .rejects.toMatchObject({status: 403, code: 'OVERVIEW_MEMBERSHIP_LOST'});
        await expect(saveOverviewVisibilityForProfile(reference, 'hidden', guest))
            .resolves.toEqual({visibility: 'hidden', overviewHidden: true, archived: false});
        expect(await getVisibilityPreferences(guest.id, [reference])).toEqual(new Map([[archiveKey(reference), 'hidden']]));
        expect(await getVisibilityPreferences(owner.id, [reference])).toEqual(new Map());

        // Shared archive changes card placement, independently of the preserved
        // ballot and native owner-only restore/delete/duplicate responsibilities.
        await surveys.setSurveyArchived(id, true, actor(owner));
        const hidden = await readOverviewForProfile({collection: 'owner', region: 'hidden', type: 'survey', q: title}, owner);
        expect(hidden.items).toHaveLength(1);
        expect(hidden.items[0]).toMatchObject({id, archived: true, eventContext: null, children: null,
            capabilities: {archive: false, restore: true, duplicate: true, remove: true}});
        expect((await surveys.readSurvey(id, actor(guest))).data.ownAnswers).toEqual({[choice.id]: 'no'});
    }), 15_000);

    /**
     * Reject nonowner metadata/archive commands, then apply actual owner metadata and explicit archival transitions.
     * Require undated lifecycle facts while Guest voting and collaborative choice addition remain usable during archival.
     * Restore without losing the saved ballot and reject automatic scheduling, preserving Survey's standalone lifecycle semantics.
     */
    it('keeps properties and archive owner-only without suspending participant ballots', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const rootCount = await AppDataSource.getRepository(Survey).count();
        await expect(surveys.patchSurveyMetadata(id, {title: 'Forbidden'}, actor(guest))).rejects.toMatchObject({status: 403});
        await expect(surveys.setSurveyArchived(id, true, actor(participant))).rejects.toMatchObject({status: 403});
        await surveys.patchSurveyMetadata(id, {title: 'Updated gathering', description: 'Owner details'}, actor(owner));
        expect(await AppDataSource.getRepository(Survey).findOneByOrFail({id}))
            .toMatchObject({title: 'Updated gathering', ownerId: owner.id});
        expect(await AppDataSource.getRepository(Survey).count()).toBe(rootCount);

        // Archival changes placement while preserving collaborative voting and choice addition on the same saved root.
        await surveys.setSurveyArchived(id, true, actor(owner));
        expect((await surveys.readSurvey(id, actor(guest))).data).toMatchObject({title: 'Updated gathering', archived: true});
        const reference = {type: 'survey' as const, id};
        expect((await getArchiveStates([reference])).get(archiveKey(reference)))
            .toMatchObject({archived: true, hasAutomaticSchedule: false});
        const choice = (await surveys.readSurvey(id, actor(guest))).data.combinations[0]!;
        await surveys.submitSurveyBallot(id, {answers: {[choice.id]: 'yes'}}, actor(guest));
        await surveys.addSurveyCombination(id, {weekday: 'SUN', nthWeek: '4'}, actor(participant));
        expect((await surveys.readSurvey(id, actor(owner))).data.responses).toHaveLength(1);

        // Explicit restore retains the ballot; undated Surveys still cannot acquire an automatic date schedule.
        await surveys.setSurveyArchived(id, false, actor(owner));
        expect((await surveys.readSurvey(id, actor(owner))).data.archived).toBe(false);
        expect((await getArchiveStates([reference])).get(archiveKey(reference)))
            .toMatchObject({archived: false, hasAutomaticSchedule: false});
        expect(await surveyService.getResponsesByProfileId(guest.id))
            .toContainEqual(expect.objectContaining({entityId: id, answer: 'yes'}));
    }));

    /**
     * Persist a Guest answer and verify the versioned string choice ID still refers to a numeric native relation.
     * Reject the Guest's delete while keeping the root, then delete as owner through the actual operation.
     * Independent repositories must contain no child choices or responses afterward, proving cascade removal beyond a missing root view.
     */
    it('deletes only for the owner and cascades survey choices and ballots', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const choice = (await surveys.readSurvey(id, actor(guest))).data.combinations[0]!;
        await surveys.submitSurveyBallot(id, {answers: {[choice.id]: 'yes'}}, actor(guest));
        const [nativeChoice] = await surveyService.getCombinationsBySurveyId(id);
        expect(String(nativeChoice.id)).toBe(choice.id);
        const response = await AppDataSource.getRepository(SurveyResponse).findOneByOrFail({entity: {id}, profile: {id: guest.id}});
        expect(response.itemId).toBe(nativeChoice.id);
        expect(typeof response.itemId).toBe('number');
        await expect(surveys.deleteSurvey(id, actor(guest))).rejects.toMatchObject({status: 403});
        expect(await surveyService.getSurveyById(id)).not.toBeNull();
        await surveys.deleteSurvey(id, actor(owner));
        expect(await surveyService.getSurveyById(id)).toBeNull();
        expect(await AppDataSource.getRepository(SurveyCombination).countBy({entity: {id}})).toBe(0);
        expect(await AppDataSource.getRepository(SurveyResponse).countBy({entity: {id}})).toBe(0);
    }));
});
