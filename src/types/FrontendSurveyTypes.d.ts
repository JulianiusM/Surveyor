import type {components} from './api/v1';
import type {WeekDay, WeekInMonth} from './SurveyTypes';
import type {FrontendActionState} from './FrontendUiTypes';

/** Survey keeps ballot and combination submission presentation independent. */

export type SurveyPendingAction = 'ballot' | 'combination';

export type SurveysApiSurvey = components['schemas']['SurveyView'];

export type SurveysApiMetadata = components['schemas']['SurveyMetadata'];

/** The same recurring combination values drive creation rows and edit controls. */
export interface SurveyCombinationDraft {
    weekday: WeekDay;
    nthWeek: WeekInMonth;
}

/** Keep the shared values first so Vue preserves the existing runtime prop declaration order. */
export type CombinationFieldsProps = SurveyCombinationDraft & {
    prefix: string;
    disabled?: boolean;
    creation?: boolean;
};

export type CombinationFieldsEmits = {
    'update:weekday': [
        value: WeekDay
    ];
    'update:nthWeek': [
        value: WeekInMonth
    ];
};

export type SurveyBallotProps = {
    combinations: components['schemas']['SurveyCombination'][];
    answers: Record<string, string>;
    profileName: string;
    disabled: boolean;
    action: FrontendActionState;
};

export type SurveyBallotEmits = {
    answer: [
        id: string,
        answer: 'yes' | 'maybe' | 'no'
    ];
    submit: [
    ];
};

export type SurveyCombinationHeadersProps = {
    combinations: components['schemas']['SurveyCombination'][];
};

export interface SurveyCreationRow extends SurveyCombinationDraft {
    key: number;
}

export type SurveyResultsProps = {
    combinations: components['schemas']['SurveyCombination'][];
    responses: NonNullable<components['schemas']['SurveyView']['responses']>;
};

export type SurveySettingsProps = {
    surveyId: string;
    surveyTitle?: string;
};
