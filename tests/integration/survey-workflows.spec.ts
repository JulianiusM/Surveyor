/**
 * Exercises native Survey creation/discovery, stored header references and participant ballot replacement.
 * One guarded schema preparation supplies three independent persisted account/Profile actors; each
 * tracked scenario creates its own Survey/recurring choices through native feature operations. Assertions
 * reload actual rows, owner/participant discovery and named results, including the native empty-answer
 * to-No fallback. Drain hooks own pending SQL before connection closure. This suite does not send HTTP,
 * mount voting controls or equate the legacy form fallback with generated API input admission.
 */

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as surveyController from '../../src/backend/controller/surveyController';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {
    createSurveyWithCombinations, persistIntegrationProfile, prepareIntegrationProfileFixture, submitSurveyResponses,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

beforeAll(

    /**
     * Prepare this file's guarded production-schema fixture and retain three independent persisted Profiles.
     * The shared keyword tracks schema/account setup through settlement, returning owner and two voting
     * actors for later native calls. This hook creates no Survey or expected ballot projection; cases
     * allocate their own resources and any setup failure retains its actual framework outcome.
     */
    async function prepareWorkflowActors() {
        ({owner, participant, secondParticipant} = await prepareIntegrationProfileFixture());
    });
beforeEach(drainIntegrationDatabaseFixtures);

afterEach(drainIntegrationDatabaseFixtures);
afterAll(

    /**
     * Await all tracked native Survey fixture work before closing the integration datasource.
     * Teardown follows real SQL settlement after success or failure rather than cancelling work or
     * turning a timeout into a pass. The hook performs no new schema reset or broad file cleanup;
     * subsequent suite preparation retains its own guarded database lifetime.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register native Survey stories for owned discovery, choice maintenance and persisted participant ballots.
 * The stories create independent actual Surveys under the prepared owner and participant Profiles, then read
 * saved answer kinds, native result names and the empty-answer fallback through existing feature operations.
 * This group creates no HTTP session or generated adapter result; surrounding hooks own the guarded datasource lifetime.
 */
describe('survey user stories', () => {

    /**
     * Create the real Survey with two independently expected recurring choices and compare owner/nonowner discovery.
     * Set and clear its stored header reference, then delete through the actual feature owner.
     * Reloaded discovery must omit the deleted root; no uploaded image bytes or HTTP route substitute for those persisted assertions.
     */
    it('creates choices, retains owned discovery and edits then deletes the actual Survey', withIntegrationDatabaseFixture(async () => {
        const [surveyId, combinations] = await createSurveyWithCombinations(owner.id);
        expect(await surveyService.getSurveyById(surveyId)).toMatchObject({title: 'Camp date survey', ownerId: owner.id});
        expect(combinations).toHaveLength(2);
        expect(combinations).toMatchObject([{weekday: 'MON', nthWeek: '1'}, {weekday: 'FRI', nthWeek: 'LAST'}]);
        expect((await surveyService.getSurveysByProfileId(owner.id)).map(survey => survey.id)).toContain(surveyId);
        expect((await surveyService.getSurveysByProfileId(participant.id)).map(survey => survey.id)).not.toContain(surveyId);

        // Header reference replacement/removal stays separate from owned discovery and actual resource deletion.
        await updateRootHeader('survey', surveyId, 'survey.jpg');
        expect(await surveyService.getSurveyById(surveyId)).toMatchObject({headerImg: 'survey.jpg'});
        await updateRootHeader('survey', surveyId, null);
        expect(await surveyService.getSurveyById(surveyId)).toMatchObject({headerImg: null});

        const survey = await surveyService.getSurveyById(surveyId);
        await surveyController.deleteEntity(survey!, {profile: owner});
        expect((await surveyService.getSurveysByProfileId(owner.id)).map(survey => survey.id)).not.toContain(surveyId);
    }));

    /**
     * Submit real Yes/Maybe answers, replace one Profile's ballot and retain a second Profile's separate response.
     * Compare persisted entity/item identities, participation discovery and exact named result groups.
     * Finally exercise the native empty-string-to-No normalization explicitly, preserving its boundary apart from versioned API validation.
     */
    it('persists native answer kinds, named participant results and empty-answer fallback', withIntegrationDatabaseFixture(async () => {
        const [surveyId, combinations] = await createSurveyWithCombinations(owner.id);
        await submitSurveyResponses(surveyId, participant, {
            [combinations[0].id]: 'yes', [combinations[1].id]: 'maybe',
        });
        expect(await surveyService.getResponsesByProfileId(participant.id)).toEqual(expect.arrayContaining([
            expect.objectContaining({entityId: surveyId, itemId: combinations[0].id, answer: 'yes'}),
            expect.objectContaining({entityId: surveyId, itemId: combinations[1].id, answer: 'maybe'}),
        ]));
        expect((await surveyService.getSurveysByParticipant(participant.id)).map(survey => survey.id)).toContain(surveyId);

        // Replacing one actor's ballot omits its earlier second answer while the second actor retains a distinct row.
        await submitSurveyResponses(surveyId, participant, {[combinations[0].id]: 'yes'});
        await submitSurveyResponses(surveyId, secondParticipant, {[combinations[1].id]: 'maybe'});
        expect(await surveyService.getResponsesSorted(surveyId)).toEqual({
            [participant.id]: [expect.objectContaining({profileId: participant.id, name: participant.name, combinationId: combinations[0].id, answer: 'yes'})],
            [secondParticipant.id]: [expect.objectContaining({profileId: secondParticipant.id, name: secondParticipant.name, combinationId: combinations[1].id, answer: 'maybe'})],
        });

        // Deliberately bypass the typed answer vocabulary to retain the native form boundary's empty-string fallback.
        await submitSurveyResponses(surveyId, participant, {[combinations[0].id]: '' as never});
        expect(await surveyService.getResponsesByProfileId(participant.id)).toContainEqual(expect.objectContaining({entityId: surveyId, answer: 'no'}));
    }));
});
