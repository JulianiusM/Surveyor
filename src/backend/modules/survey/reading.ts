/**
 * Prepares Survey structural content and API views through the staged normalized ordinary-read boundary.
 * The shared resource reader admits the exact Survey and holds its source snapshot before loading root
 * and recurring combinations. Source identity, numeric combination IDs and generated enum choices are
 * checked before description/header/archive projection. Ballots, respondent identities, own answers
 * and action controls remain with the active Survey workflow; these readers activate no route or cutover.
 */


import type {SurveyViewContract} from '../../../types/shared/ApiSchemas';
import type {PermissionSurveyContent, PermissionReadContext, PermissionResourceReadSession, SessionLike} from '../../../types/server/PermissionTypes';
import type {EntityManager} from 'typeorm';


import {surveyOccurrences, surveyWeekdays} from '../../../common/generated/domainChoices';
import {getCombinationsBySurveyId, getSurveyById} from '../database/services/SurveyService';
import {APIError} from '../lib/errors';
import {projectEntityHeader} from '../lib/presentation/entityCards';
import {sameUuid} from '../../../common/lib/uuid';
import {projectPermissionDescription} from '../permissions/delivery/information';
import {withPermissionResourceRead} from '../permissions/reading/reading';
import {presentSurveyView} from './presentation';

/**
 * Read one Survey's admitted title, protected description selection and recurring combinations.
 * The supplied Session and resource ID enter the common normalized resource-read owner, which supplies
 * the manager and permission context used by surveyContent. Return structural content only; source
 * failure propagates and neither respondent/ballot access nor a live workflow activation is implied.
 */
export function readPermissionSurveyContent(id: string, session: SessionLike): Promise<PermissionSurveyContent> {
    return withPermissionResourceRead({resource: {resourceType: 'survey', resourceId: id}, session},
        async (manager, context) => (await surveyContent(manager, context)).content);
}

/**
 * Load structural Survey facts using the supplied admitted manager and permission context.
 * Require the root and validate each saved combination's parent UUID, positive safe integer ID and
 * generated weekday/occurrence values, throwing the existing 503 source error for incomplete evidence.
 * Return permission-selected content plus header/archive appearance from that root. No ballot/results
 * are loaded, and this helper relies on the enclosing resource reader for current actor/root admission.
 */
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

    // Keep description permission selection independent from ordinary structure and local appearance.
    const content: PermissionSurveyContent = {resource: context.resource, title: survey.title, ...projectPermissionDescription(context, survey.description),
        combinations: combinations.map(combination => ({id: combination.id, weekday: combination.weekday, nthWeek: combination.nthWeek}))};
    return {content, appearance: {...projectEntityHeader('survey', survey), archived: Boolean(survey.archivedAt)}};
}

/**
 * Prepare a generated Survey view for one admitted normalized structural read.
 * Load content and appearance through surveyContent inside the common resource-read callback, then
 * reuse the sole Survey presenter without ballot/result/action context. Preserve absent description
 * and protected context fields; errors propagate through the owning snapshot, and no route or permission
 * activation is performed by calling this prepared adapter.
 */
export function readPermissionSurveyView(id: string, session: PermissionResourceReadSession): Promise<SurveyViewContract> {
    return withPermissionResourceRead({resource: {resourceType: 'survey', resourceId: id}, session}, async (manager, context) => {
        const {content, appearance} = await surveyContent(manager, context);

        // Ordinary structure and appearance share the held source snapshot. Protected ballot/result fields
        // remain absent; existing live Survey callers supply their independently admitted context explicitly.
        return presentSurveyView({id: content.resource.resourceId, title: content.title,
            ...(Object.hasOwn(content, 'description') ? {description: content.description} : {}), combinations: content.combinations}, appearance);
    });
}
