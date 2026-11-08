import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as surveyController from '../../src/backend/controller/surveyController';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {createSurveyWithCombinations, persistIntegrationProfile, submitSurveyResponses} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture} from '../support/database';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

async function prepareSurveyFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile();
    participant = await persistIntegrationProfile();
    secondParticipant = await persistIntegrationProfile();
}
async function prepareNativeIntegrationFixture(): Promise<void> { await withIntegrationDatabaseFixture(prepareSurveyFixture)(); }
beforeAll(async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

describe('survey user stories', () => {
    it('creates choices, retains owned discovery and edits then deletes the actual Survey', withIntegrationDatabaseFixture(async () => {
        const [surveyId, combinations] = await createSurveyWithCombinations(owner.id);
        expect(await surveyService.getSurveyById(surveyId)).toMatchObject({title: 'Camp date survey', ownerId: owner.id});
        expect(combinations).toHaveLength(2);
        expect(combinations).toMatchObject([{weekday: 'MON', nthWeek: '1'}, {weekday: 'FRI', nthWeek: 'LAST'}]);
        expect((await surveyService.getSurveysByProfileId(owner.id)).map(survey => survey.id)).toContain(surveyId);
        expect((await surveyService.getSurveysByProfileId(participant.id)).map(survey => survey.id)).not.toContain(surveyId);
        await surveyService.updateHeaderImage(surveyId, 'survey.jpg');
        expect(await surveyService.getSurveyById(surveyId)).toMatchObject({headerImg: 'survey.jpg'});
        await surveyService.updateHeaderImage(surveyId, null);
        expect(await surveyService.getSurveyById(surveyId)).toMatchObject({headerImg: null});
        const survey = await surveyService.getSurveyById(surveyId);
        await surveyController.deleteEntity(survey!, {profile: owner});
        expect((await surveyService.getSurveysByProfileId(owner.id)).map(survey => survey.id)).not.toContain(surveyId);
    }));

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
        await submitSurveyResponses(surveyId, participant, {[combinations[0].id]: 'yes'});
        await submitSurveyResponses(surveyId, secondParticipant, {[combinations[1].id]: 'maybe'});
        expect(await surveyService.getResponsesSorted(surveyId)).toEqual({
            [participant.id]: [expect.objectContaining({profileId: participant.id, name: participant.name, combinationId: combinations[0].id, answer: 'yes'})],
            [secondParticipant.id]: [expect.objectContaining({profileId: secondParticipant.id, name: secondParticipant.name, combinationId: combinations[1].id, answer: 'maybe'})],
        });
        await submitSurveyResponses(surveyId, participant, {[combinations[0].id]: '' as never});
        expect(await surveyService.getResponsesByProfileId(participant.id)).toContainEqual(expect.objectContaining({entityId: surveyId, answer: 'no'}));
    }));
});
