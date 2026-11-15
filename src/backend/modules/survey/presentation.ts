/**
 * Builds Survey API views for the existing ballot workflow and staged ordinary structural reads.
 * Both consumers reuse title, optional description, header/archive appearance and recurring combinations.
 * The live Survey owner supplies independently admitted named responses, own answers, Profile label
 * and command capabilities; omitted context stays absent for structural readers. This pure projection
 * does not load respondents, infer voting authority or introduce a second answer/result model.
 */


import type {SurveyViewContract} from '../../../types/shared/ApiSchemas';
import type {SurveyViewContent, SurveyViewAppearance, SurveyViewContext} from '../../../types/shared/SurveyTypes';


/**
 * Type Survey presentation for live callers supplying the complete existing ballot/result context.
 * The result retains required response, own-answer, Profile-label and capability fields, matching
 * that supplied context. This signature adds no ballot authority; the common implementation below
 * copies only actual context fields after the Survey owner has admitted them.
 */
export function presentSurveyView(content: SurveyViewContent,
    appearance: SurveyViewAppearance, context: Required<SurveyViewContext>): SurveyViewContract & Required<SurveyViewContext>;

/**
 * Type Survey presentation for structural readers and callers with optional context.
 * The shared Survey wire contract permits missing ballot, response and capability families, allowing
 * ordinary structure to be represented without fabricated empty results. The implementation below
 * uses the same structure/appearance conversion as the live complete-context consumer.
 */
export function presentSurveyView(content: SurveyViewContent,
    appearance: SurveyViewAppearance, context?: SurveyViewContext): SurveyViewContract;

/**
 * Combine admitted Survey structure, explicit appearance and optional ballot/result/action context.
 * Convert saved combination IDs to their established wire strings and copy weekday/occurrence values.
 * Only context fields that are actually supplied enter the result, preserving omitted answers/results
 * instead of inventing empty ballots. Return the shared generated Survey view; the complete-context
 * overload retains those required fields for live callers, and all source/permission checks remain upstream.
 */
export function presentSurveyView(content: SurveyViewContent,
    appearance: SurveyViewAppearance, context?: SurveyViewContext): SurveyViewContract {

    // One conversion supplies stable wire IDs to the existing ballot/results components. Structural Read
    // alone contributes no empty response list, own ballot, profile label or command capability.
    return {entityType: 'survey', id: content.id, title: content.title,
        ...(content.description !== undefined ? {description: content.description} : {}),
        headerUrl: appearance.headerUrl, headerVersion: appearance.headerVersion, archived: appearance.archived,
        combinations: content.combinations.map(combination => ({id: String(combination.id), weekday: combination.weekday, nthWeek: combination.nthWeek})),
        ...(context?.responses !== undefined ? {responses: context.responses} : {}),
        ...(context?.ownAnswers !== undefined ? {ownAnswers: context.ownAnswers} : {}),
        ...(context?.profileName !== undefined ? {profileName: context.profileName} : {}),
        ...(context?.capabilities !== undefined ? {capabilities: context.capabilities} : {})};
}
