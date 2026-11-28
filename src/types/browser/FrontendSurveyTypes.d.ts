/**
 * Owns Survey component inputs, controlled events and local recurring-combination draft rows.
 * Creation and collaborative combination controls share the generated weekday/occurrence vocabulary, while the
 * personal ballot and named results retain separate projections and submission state. These contracts connect
 * Vue presentation to shared API shapes; they do not perform ballot replacement, infer private response access
 * or turn local DOM row keys into persisted combination identities.
 */



import type {SurveyCombinationContract, SurveyMetadataContract, SurveyViewContract} from '../shared/ApiSchemas';
import type {SurveyAnswer, WeekDay, WeekInMonth} from '../shared/SurveyTypes';
import type {FrontendActionState} from './FrontendUiTypes';

/** Survey keeps ballot and combination submission presentation independent. */

export type SurveyPendingAction = 'ballot' | 'combination';

export type SurveysApiSurvey = SurveyViewContract;

export type SurveysApiMetadata = SurveyMetadataContract;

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
    combinations: SurveyCombinationContract[];
    answers: Record<string, string>;
    profileName: string;
    canSubmit: boolean;
    disabled: boolean;
    action: FrontendActionState;
};

export type SurveyBallotEmits = {
    answer: [
        id: string,
        answer: NonNullable<SurveyAnswer>
    ];
    submit: [
    ];
};

export type SurveyCombinationHeadersProps = {
    combinations: SurveyCombinationContract[];
};

export interface SurveyCreationRow extends SurveyCombinationDraft {
    key: number;
}

export type SurveyResultsProps = {
    combinations: SurveyCombinationContract[];
    responses: NonNullable<SurveyViewContract['responses']>;
};

export type SurveySettingsProps = {
    surveyId: string;
    surveyTitle?: string;
};
