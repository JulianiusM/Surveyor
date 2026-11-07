import type {SurveyCombination} from '../backend/modules/database/entities/surveys/SurveyCombination';
import type {EntityManager} from 'typeorm';
import type {Survey} from '../backend/modules/database/entities/surveys/Survey';
import type {WeekDay, WeekInMonth, SurveyAnswer} from './SurveyTypes';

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

export type SurveyLockAction<T> = (manager: EntityManager, current: Survey | null) => Promise<T>;
