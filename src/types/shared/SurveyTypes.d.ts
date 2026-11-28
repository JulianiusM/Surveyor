/**
 * Owns browser-safe Survey view projections and recurring-choice/answer vocabularies used by both runtimes.
 * Server presenters and Vue consumers reference the same generated content, appearance and optional personal-context
 * fields, while legacy numeric combination identities remain an explicit source-projection adaptation. Raw joined
 * response rows, ORM records and write-preparation callbacks stay in the private server Survey owner; these aliases
 * neither disclose omitted ballots/results nor implement voting or ownership rules.
 */

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {
    SurveyAnswerValueContract,
    SurveyCombinationContract,
    SurveyCombinationInputContract,
    SurveyViewContract,
} from './ApiSchemas';





/** Personal ballots, named results and commands are supplied only by their actual admitted context. */
export type SurveyViewContext = Partial<Pick<SurveyViewContract, 'responses' | 'ownAnswers' | 'profileName' | 'capabilities'>>;

export type SurveyViewContent = Pick<SurveyViewContract, 'id' | 'title' | 'description'> & {
    combinations: readonly (Omit<SurveyCombinationContract, 'id'> & {id: string | number})[];
};

export type SurveyViewAppearance = Pick<SurveyViewContract, 'headerUrl' | 'headerVersion' | 'archived'>;

export type WeekDay = SurveyCombinationInputContract['weekday'];
export type WeekInMonth = SurveyCombinationInputContract['nthWeek'];
export type SurveyAnswer = SurveyAnswerValueContract | null;
