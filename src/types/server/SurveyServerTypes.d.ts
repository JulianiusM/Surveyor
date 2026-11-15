/**
 * Owns private Survey controller, date-expansion, query-aggregation and persistence callback contracts.
 * Server operations normalize partial combination rows, retain raw Profile/combination join identities while grouping
 * responses, and supply the existing manager/current-root scope to locked work. Optional response preparation belongs
 * to the actual write adapter. Only wire projections and finite weekday/answer vocabularies cross through shared
 * Survey declarations; these raw query rows and callbacks are not browser API shapes.
 */

import type {SurveyCombination} from '../../backend/modules/database/entities/surveys/SurveyCombination';
import type {EntityManager} from 'typeorm';
import type {Survey} from '../../backend/modules/database/entities/surveys/Survey';
import type {WeekDay, WeekInMonth, SurveyAnswer} from '../shared/SurveyTypes';
import type {MutationResultContract} from '../shared/ApiSchemas';

/** Private Survey controller, operation and persistence contracts; shared vocabulary remains browser-safe. */
export type SurveyCombinationInput = {
    combinations: Partial<SurveyCombination>[];
};

export type MonthlySurveyDay = {
    weekday: WeekDay;
    week: number | 'LAST';
};

export type SurveyConstraintError = {
    code?: string;
};

export type SurveyAnswerRecord = {
    [p: string]: SurveyAnswer;
};

export type MonthlySurveyDate = {
    weekday: WeekDay;
    week: WeekInMonth;
};

/**
 * Perform controller-owned Survey work using the DBAL's current manager and pessimistically locked root row.
 * current is null when no root was found; the callback chooses the corresponding business outcome and must keep
 * delegated persistence on this manager. Resolve the operation's T or reject to propagate through the existing
 * transaction; receiving this snapshot does not independently grant page, property or ownership authority.
 */
export type SurveyLockAction<T> = (manager: EntityManager, current: Survey | null) => Promise<T>;

/** Private response-join row before the Survey feature assembles separately admitted named results. */
export type BasePicked = {
    id: number;
    answer: SurveyAnswer | null;
    combinationId: number;
    profileId: string;
    name: string;
};

/** Query aggregation keeps raw Profile/combination rows private to backend Survey operations. */
export type GroupedResponses = Record<string, BasePicked[]>;

/**
 * Prepare the generated mutation acknowledgement before the existing Survey controller performs its write.
 * The supplied result is the intended response projection, not proof of commit; synchronous preparation failure
 * aborts that command before persistence begins. Return no value and retain no browser callback or separate write
 * scope, leaving unique-combination, authorization and database outcomes with the actual controller/DBAL owners.
 */
export type SurveyMutationPreparation = (result: MutationResultContract) => void;
