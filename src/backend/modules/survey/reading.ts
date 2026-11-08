import type {PermissionSurveyContent} from '../../../types/PermissionInformationTypes';
import type {SessionLike} from '../../../types/PermissionTypes';
import {surveyOccurrences, surveyWeekdays} from '../../../common/generated/domainChoices';
import {getCombinationsBySurveyId, getSurveyById} from '../database/services/SurveyService';
import {APIError} from '../lib/errors';
import {sameUuid} from '../lib/util';
import {projectPermissionDescription} from '../permissions/information';
import {withPermissionResourceRead} from '../permissions/reading';

/** Read actual Survey structure after ordinary entry on the same admitted snapshot.
 * Respondent identities, ballots and own answers remain absent until the Survey owner adopts their exact
 * source authority; ordinary Read does not invent a second ballot model or a misleading empty result. */
export function readPermissionSurveyContent(id: string, session: SessionLike): Promise<PermissionSurveyContent> {
    return withPermissionResourceRead({resource: {resourceType: 'survey', resourceId: id}, session}, async (manager, context) => {
        // The common entry has resolved actual physical root identity and current Read before either source query.
        const survey = await getSurveyById(context.resource.resourceId, manager);
        if (!survey) throw new APIError('Survey source unavailable', {}, 503);
        const combinations = await getCombinationsBySurveyId(survey.id, manager);
        for (const combination of combinations) {
            if (!sameUuid(combination.entityId, survey.id) || !Number.isSafeInteger(combination.id) || combination.id < 1
                || !surveyWeekdays.includes(combination.weekday) || !surveyOccurrences.includes(combination.nthWeek)) {
                throw new APIError('Survey combination source unavailable', {}, 503);
            }
        }
        return {resource: context.resource, title: survey.title, ...projectPermissionDescription(context, survey.description),
            combinations: combinations.map(combination => ({id: combination.id, weekday: combination.weekday, nthWeek: combination.nthWeek}))};
    });
}
