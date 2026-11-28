/**
 * Owns Survey display identities and the shared weekday/answer presentation maps.
 * Creation and collaborative combination editors identify recurring choices by weekday plus occurrence, while
 * ballot and named-result components share answer colors without changing submitted values. The maps name
 * catalog entries and styles only; ballot replacement, combination uniqueness and access remain server-owned.
 */


import type {SurveyCombinationInputContract} from '../../../types/shared/ApiSchemas';
import type {SurveyAnswer, WeekDay} from '../../../types/shared/SurveyTypes';


/**
 * Build the local display identity of an admitted recurring weekday/occurrence pair.
 * Both values come from the generated Survey combination contract and are joined verbatim with a slash.
 * The key is independent of a persisted row ID or a creation-row DOM key and performs no duplicate admission.
 */
export function combinationIdentity(combination: SurveyCombinationInputContract): string {
    return combination.weekday + '/' + combination.nthWeek;
}

/** Both combination inputs and read-only column headings select the same catalog
 * owner. The mapping keeps dynamic weekday labels typed without a copied catalog. */
export const weekdayMessages = {
    MON: 'survey.weekday.MON', TUE: 'survey.weekday.TUE', WED: 'survey.weekday.WED', THU: 'survey.weekday.THU',
    FRI: 'survey.weekday.FRI', SAT: 'survey.weekday.SAT', SUN: 'survey.weekday.SUN',
} as const satisfies Record<WeekDay, string>;

/** Ballot choices and named results use the same answer colors. Capitalization
 * remains with each surface's catalog keys; no answer or authority is inferred. */
export const answerVariants = {
    yes: 'success',
    maybe: 'warning',
    no: 'danger',
} as const satisfies Record<Exclude<SurveyAnswer, null>, string>;
