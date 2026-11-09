/** Prepare admitted Survey structure for normalized read consumers while keeping respondent and ballot authority separate.
 * This staged reader does not replace the active Survey workflow before its independently authorized cutover. */

import type {PermissionSurveyContent, PermissionReadContext, SessionLike} from '../../../types/PermissionTypes';
import type {EntityManager} from 'typeorm';
import type {components} from '../../../types/api/v1';

import {surveyOccurrences, surveyWeekdays} from '../../../common/generated/domainChoices';
import {getCombinationsBySurveyId, getSurveyById} from '../database/services/SurveyService';
import {APIError} from '../lib/apiError';
import {projectEntityHeader, sameUuid} from '../lib/util';
import {projectPermissionDescription} from '../permissions/information';
import {withPermissionResourceRead} from '../permissions/reading';
import {presentSurveyView} from './presentation';

/** Read actual Survey structure after ordinary entry on the same admitted snapshot.
 * Respondent identities, ballots and own answers remain absent until the Survey owner adopts their exact
 * source authority; ordinary Read does not invent a second ballot model or a misleading empty result. */
export function readPermissionSurveyContent(id: string, session: SessionLike): Promise<PermissionSurveyContent> {
    return withPermissionResourceRead({resource: {resourceType: 'survey', resourceId: id}, session},
        async (manager, context) => (await surveyContent(manager, context)).content);
}

/** Load the saved structure and local appearance after common admission, preserving the actual ballot owner. */
async function surveyContent(manager: EntityManager, context: PermissionReadContext) {

    // The common entry has resolved actual physical root identity and current Read before either source query.
    const survey = await getSurveyById(context.resource.resourceId, manager);
    if (!survey) throw new APIError('Survey source unavailable', {}, 503);
    const combinations = await getCombinationsBySurveyId(survey.id, manager);

    // A missing/foreign combination or invalid enum is incomplete source evidence, not an empty Survey.
    for (const combination of combinations) {
        if (!sameUuid(combination.entityId, survey.id) || !Number.isSafeInteger(combination.id) || combination.id < 1
            || !surveyWeekdays.includes(combination.weekday) || !surveyOccurrences.includes(combination.nthWeek)) {
            throw new APIError('Survey combination source unavailable', {}, 503);
        }
    }
    const content: PermissionSurveyContent = {resource: context.resource, title: survey.title, ...projectPermissionDescription(context, survey.description),
        combinations: combinations.map(combination => ({id: combination.id, weekday: combination.weekday, nthWeek: combination.nthWeek}))};
    return {content, appearance: {...projectEntityHeader('survey', survey), archived: Boolean(survey.archivedAt)}};
}

/** Prepare the actual Survey DTO without inventing respondent results, personal answers or command context. */
export function readPermissionSurveyView(id: string, session: SessionLike): Promise<components['schemas']['SurveyView']> {
    return withPermissionResourceRead({resource: {resourceType: 'survey', resourceId: id}, session}, async (manager, context) => {
        const {content, appearance} = await surveyContent(manager, context);

        // Ordinary structure and appearance share the held source snapshot. Protected ballot/result fields
        // remain absent; existing live Survey callers supply their independently admitted context explicitly.
        return presentSurveyView({id: content.resource.resourceId, title: content.title,
            ...(Object.hasOwn(content, 'description') ? {description: content.description} : {}), combinations: content.combinations}, appearance);
    });
}
