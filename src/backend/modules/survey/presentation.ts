/** Assemble the actual Survey view from ordinary structure and separately admitted ballot/result/action context.
 * This shared presentation creates no voting permission, respondent population or replacement ballot model. */

import type {SurveyViewContent, SurveyViewAppearance, SurveyViewContext} from '../../../types/SurveyTypes';
import type {components} from '../../../types/api/v1';

/** Preserve the supplied context's actual fields for established live callers. */
export function presentSurveyView(content: SurveyViewContent,
    appearance: SurveyViewAppearance, context: Required<SurveyViewContext>): components['schemas']['SurveyView'] & Required<SurveyViewContext>;
export function presentSurveyView(content: SurveyViewContent,
    appearance: SurveyViewAppearance, context?: SurveyViewContext): components['schemas']['SurveyView'];
export function presentSurveyView(content: SurveyViewContent,
    appearance: SurveyViewAppearance, context?: SurveyViewContext): components['schemas']['SurveyView'] {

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
